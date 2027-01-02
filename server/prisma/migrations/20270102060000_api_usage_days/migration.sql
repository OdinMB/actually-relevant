-- Daily totals of outside calls of the public API and of widget views (.context/public-website.md,
-- "Usage counting"). Nothing is dropped. No address, user agent or requested id is stored.

-- CreateTable
CREATE TABLE "api_usage_days" (
    "day" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "caller" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "status" INTEGER NOT NULL,
    "requests" INTEGER NOT NULL,

    CONSTRAINT "api_usage_days_pkey" PRIMARY KEY ("day","kind","route","caller","program","status")
);

-- CreateTable
CREATE TABLE "api_usage_day_addresses" (
    "day" DATE NOT NULL,
    "addresses" INTEGER NOT NULL,
    "busiest_requests" INTEGER NOT NULL,
    "busiest_program" TEXT NOT NULL,

    CONSTRAINT "api_usage_day_addresses_pkey" PRIMARY KEY ("day")
);

ALTER TABLE "api_usage_days" ADD CONSTRAINT "api_usage_days_kind_check" CHECK ("kind" IN ('api', 'widget'));
