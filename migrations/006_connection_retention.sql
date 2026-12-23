alter table "lunch_money_connection" add column "purgeAt" integer;

create index "connection_purge_idx" on "lunch_money_connection" ("purgeAt")
  where "purgeAt" is not null;

create view "active_connection" as
  select * from "lunch_money_connection" where "purgeAt" is null;
