/*
  Warnings:

  - A unique constraint covering the columns `[recipientEmail,activityTitle,issuerName]` on the table `certificates` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "certificates_recipientEmail_activityTitle_issuerName_key" ON "certificates"("recipientEmail", "activityTitle", "issuerName");
