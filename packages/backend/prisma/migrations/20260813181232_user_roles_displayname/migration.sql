-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'USER_PREMIUM_P1';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "displayName" TEXT;
