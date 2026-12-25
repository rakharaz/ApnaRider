# Docker

Docker Compose runs the Next.js app and MySQL 8. The database is available on
host port `3308` (for example, to avoid a local XAMPP MySQL on `3306`); the
application is available at <http://localhost:3000>. The app waits for MySQL to
be healthy and runs `prisma db push` before starting Next.js.

Create the local environment file and set a unique `AUTH_SECRET` before starting
the production-mode app:

```powershell
Copy-Item .env.example .env
notepad .env
```

Build the application image:

```sh
docker compose build
```

Start the database and application:

```sh
docker compose up -d
docker compose ps
docker compose logs -f app
```

Seed sample catalog data and create the first admin account. Replace the
password placeholder with a unique strong password:

```sh
docker compose exec app sh -c 'ADMIN_NAME="ApnaRider Admin" ADMIN_MOBILE="03000000000" ADMIN_PASSWORD="replace-with-a-strong-password" npm run db:seed'
```

Stop the services while preserving the MySQL and rider-upload volumes:

```sh
docker compose down
```

To also delete the database and uploaded-slip contents, run `docker compose down -v`.
