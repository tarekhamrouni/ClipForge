import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { test, expect } from "vitest";

test("manual grants bind to existing accounts and enforce ownership, expiry and admin-only writes", async () => {
  const pg = new PGlite();
  const migration = readFileSync("supabase/migrations/202612120001_premium_grants.sql", "utf8");
  const select = "select user_id, premium, expires_at from public.premium_grants";
  const id = "00000000-0000-4000-8000-000000000001";
  try {
    await pg.exec(`
 create role authenticated; create role anon;
 create schema auth;
 create table auth.users(id uuid primary key,email text,deleted_at timestamptz);
 create function auth.uid() returns uuid language sql as $$select '${id}'::uuid$$;
 grant usage on schema auth to authenticated;
 insert into auth.users values ('${id}','owner@example.com',null),
 ('00000000-0000-4000-8000-000000000002','other@example.com',null);`);
    await pg.exec(migration);
    await pg.exec("insert into premium_grants(email) values (' OWNER@example.com '),('other@example.com')");
    await pg.exec(migration);
    await expect(pg.exec("insert into premium_grants(email) values ('unknown@example.com')")).rejects.toThrow(
      "No ClipForge account",
    );
    await pg.exec("set role anon");
    await expect(pg.query(select)).rejects.toThrow("permission denied");
    await pg.exec("reset role;set role authenticated");
    expect((await pg.query(select)).rows).toEqual([{ user_id: id, premium: true, expires_at: null }]);
    for (const command of [
      "delete from premium_grants",
      "update premium_grants set premium=true",
      "insert into premium_grants(email) values ('owner@example.com')",
    ]) {
      await expect(pg.exec(command)).rejects.toThrow("permission denied");
    }
    for (const change of ["premium=false", "premium=true,expires_at=now()-interval '1 second'"]) {
      await pg.exec("reset role;update premium_grants set " + change + ";set role authenticated");
      expect((await pg.query(select)).rows).toHaveLength(0);
    }
    await pg.exec(
      "reset role;insert into premium_grants(email,premium,expires_at) values ('owner@example.com',true,now()+interval '30 days') on conflict(user_id) do update set premium=true,expires_at=excluded.expires_at;set role authenticated",
    );
    expect((await pg.query(select)).rows).toHaveLength(1);
    await pg.exec(
      "reset role;delete from premium_grants where email='owner@example.com';set role authenticated",
    );
    expect((await pg.query(select)).rows).toHaveLength(0);
  } finally {
    await pg.close();
  }
}, 30000);
