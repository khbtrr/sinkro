-- AlterTable
ALTER TABLE "schedule" ADD COLUMN "target_all" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "client_group" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "default_playlist_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_group_member" (
    "client_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,

    CONSTRAINT "client_group_member_pkey" PRIMARY KEY ("client_id","group_id")
);

-- CreateTable
CREATE TABLE "schedule_target" (
    "schedule_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,

    CONSTRAINT "schedule_target_pkey" PRIMARY KEY ("schedule_id","group_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_group_name_key" ON "client_group"("name");

-- CreateIndex
CREATE INDEX "client_group_member_group_id_idx" ON "client_group_member"("group_id");

-- CreateIndex
CREATE INDEX "schedule_target_group_id_idx" ON "schedule_target"("group_id");

-- AddForeignKey
ALTER TABLE "client_group" ADD CONSTRAINT "client_group_default_playlist_id_fkey" FOREIGN KEY ("default_playlist_id") REFERENCES "playlist"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_group_member" ADD CONSTRAINT "client_group_member_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_group_member" ADD CONSTRAINT "client_group_member_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "client_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_target" ADD CONSTRAINT "schedule_target_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_target" ADD CONSTRAINT "schedule_target_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "client_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;
