// Prisma 7 config file
import 'dotenv/config';
import { defineConfig } from '@prisma/config';
import path from 'path';

export default defineConfig({
  schema: path.join(process.cwd(), 'prisma', 'schema.prisma'),
  datasource: {
    url: process.env.DATABASE_URL
  }
});

