ALTER TABLE "Category" ADD COLUMN "requireAuthor" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Finalist" ADD COLUMN "authorName" TEXT;
