import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/db';
import { issueTokens, dashboardFor } from '@/lib/auth';
import { normalizeMobile, isValidMobile, normalizeCnic, isValidCnic, isValidEmail, VEHICLE_TYPES } from '@/lib/validators';
import { verifyAndConsumeOtp } from '@/lib/otp';

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req) {
  let b;
  try { b = await req.json(); } catch { return bad('Invalid request'); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return bad('Invalid request');

  const role = b.role === 'RIDER' ? 'RIDER' : 'CUSTOMER';
  const name = String(b.name || '').trim();
  const mobile = normalizeMobile(b.mobile);
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const cityId = Number(b.cityId);

  if (name.length < 3) return bad('Please enter your full name.');
  if (!isValidMobile(mobile)) return bad('Enter a valid mobile number (e.g. 03001234567).');
  if (!email || !isValidEmail(email)) return bad('Enter a valid email address.');
  if (password.length < 8) return bad('Password must be at least 8 characters.');

  const city = await prisma.city.findFirst({ where: { id: cityId || -1, isActive: true } });
  if (!city) return bad('Please select a city.');

  let extra = {};
  if (role === 'CUSTOMER') {
    const address = String(b.address || '').trim();
    if (address.length < 8) return bad('Please enter your delivery address.');
    extra = { addresses: { create: { label: 'Home', fullAddress: address, cityId: city.id, isDefault: true } } };
  } else {
    const cnic = normalizeCnic(b.cnic);
    const vehicleType = String(b.vehicleType || '');
    const vehicleNo = String(b.vehicleNo || '').trim().toUpperCase();
    if (!isValidCnic(cnic)) return bad('CNIC must be 13 digits.');
    if (!VEHICLE_TYPES.includes(vehicleType)) return bad('Please select a vehicle type.');
    if (vehicleNo.length < 3) return bad('Please enter your vehicle number.');
    if (await prisma.riderProfile.findUnique({ where: { cnic } })) return bad('A rider with this CNIC is already registered.', 409);
    extra = { riderProfile: { create: { cnic, vehicleType, vehicleNo, cityId: city.id } } };
  }

  if (await prisma.user.findUnique({ where: { mobile } })) return bad('This mobile number is already registered.', 409);
  if (await prisma.user.findUnique({ where: { email } })) return bad('This email is already registered.', 409);

  const otp = await verifyAndConsumeOtp({ email, purpose: 'REGISTER', code: b.otp });
  if (!otp.ok) return bad(otp.error, 400);

  let user;
  try {
    user = await prisma.user.create({
      data: {
        name,
        mobile,
        email,
        emailVerified: true,
        role,
        cityId: city.id,
        passwordHash: await bcrypt.hash(password, 10),
        ...extra
      }
    });
  } catch (error) {
    if (error?.code === 'P2002') return bad('This mobile number or email is already registered.', 409);
    console.error('[auth/register]', error);
    return bad('Unable to create your account. Please try again.', 500);
  }

  const res = NextResponse.json({ redirect: dashboardFor(user.role) }, { status: 201 });
  await issueTokens(res, user);
  return res;
}
