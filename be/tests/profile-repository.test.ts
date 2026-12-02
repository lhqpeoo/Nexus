import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import { PgProfileStore } from '../src/modules/iam/profile-repository.js';

const actor={userId:'12',sessionId:'99'};
function fixture(fail?: string) {
  const query=vi.fn(async(sql:string,_values?: unknown[])=>{
    if(fail && sql.includes(fail))throw Object.assign(new Error('Database operation failed'),{code:'XX000'});
    if(sql.startsWith('SELECT u.user_id'))return {rows:[{userId:'12',username:'buyer',fullName:'Nguyễn An',email:'buyer@example.invalid',phone:'0901234567',identityNumber:'123456789',gender:'MALE',dateOfBirth:'1998-01-01',passwordHash:'secret-hash'}],rowCount:1};
    if(sql.startsWith('SELECT r.role_code'))return {rows:[{role:'BUYER',permission:'PROFILE.VIEW'}],rowCount:1};
    return {rows:[],rowCount:0};
  });
  const release=vi.fn();
  const client={query,release};
  const store=new PgProfileStore({connect:vi.fn(async()=>client)} as unknown as pg.Pool);
  return {store,query,release};
}
describe('Profile PostgreSQL transactions',()=>{
  it('locks sessions before users and rechecks identity/status/session expiry',async()=>{
    const {store,query,release}=fixture();
    const account=await store.transaction(tx=>tx.account(actor));
    expect(account?.profile).not.toHaveProperty('passwordHash');expect(account?.passwordHash).toBe('secret-hash');
    const queries=query.mock.calls.map(([sql])=>sql);
    expect(queries.findIndex(sql=>sql.includes('ORDER BY session_id FOR UPDATE'))).toBeLessThan(queries.findIndex(sql=>sql.includes('FOR UPDATE OF u')));
    const userQuery=query.mock.calls.find(([sql])=>sql.startsWith('SELECT u.user_id'))!;
    expect(userQuery[0]).toContain('s.user_id=u.user_id');expect(userQuery[0]).toContain('u.deleted_at IS NULL');
    expect(userQuery[0]).toContain('s.expires_at>clock_timestamp()');expect(userQuery[1]).toEqual(['12','99']);
    expect(queries.at(-1)).toBe('COMMIT');expect(release).toHaveBeenCalledOnce();
  });
  it('creates the default address only when absent, using bound Unicode parameters',async()=>{
    const {store,query}=fixture();
    await store.transaction(tx=>tx.update('12',{fullName:'Nguyễn Bình',gender:'FEMALE',dateOfBirth:'1990-01-01',address:{recipientName:'Bình',phone:'0901234567',addressLine:"12 O'Brian",ward:'',district:'',province:''}}));
    const insert=query.mock.calls.find(([sql])=>sql.includes('INSERT INTO user_addresses'))!;
    expect(insert[0]).not.toContain("O'Brian");expect(insert[1]).toContain("12 O'Brian");
    expect(insert[0]).toContain('true');
  });
  it('updates an existing default address without inserting duplicates',async()=>{
    const {store,query}=fixture();
    query.mockImplementation(async()=>({rows:[],rowCount:1}));
    await store.transaction(tx=>tx.update('12',{fullName:'Nguyễn Bình',gender:'FEMALE',dateOfBirth:'1990-01-01',address:{recipientName:'Bình',phone:'0901234567',addressLine:'12 Nguyễn Huệ',ward:'',district:'',province:''}}));
    expect(query.mock.calls.some(([sql])=>sql.includes('INSERT INTO user_addresses'))).toBe(false);
  });
  it('revokes access sessions, refresh tokens, outstanding reset and verification tokens atomically',async()=>{
    const {store,query}=fixture();
    await store.transaction(async tx=>{await tx.changePassword('12','new-hash');await tx.record('12','PROFILE.CHANGE_PASSWORD','UserPasswordChanged',{ip:'127.0.0.1',userAgent:'test',traceId:'trace'});});
    const queries=query.mock.calls.map(([sql])=>sql);
    for(const table of ['user_sessions','refresh_tokens','password_reset_tokens','email_verification_tokens'])expect(queries.some(sql=>sql.startsWith('UPDATE '+table))).toBe(true);
    expect(queries.at(-1)).toBe('COMMIT');
    const audit=query.mock.calls.find(([sql])=>sql.includes('INSERT INTO audit_logs'))!;
    const outbox=query.mock.calls.find(([sql])=>sql.includes('INSERT INTO integration_outbox'))!;
    expect(JSON.stringify([audit,outbox])).not.toContain('new-hash');expect(outbox[1]).toContain('UserPasswordChanged');
  });
  it('rolls back if durable event recording fails and releases the client',async()=>{
    const {store,query,release}=fixture('INSERT INTO integration_outbox');
    await expect(store.transaction(async tx=>{await tx.changePassword('12','hash');await tx.record('12','PROFILE.CHANGE_PASSWORD','UserPasswordChanged',{ip:'',userAgent:'',traceId:'trace'});})).rejects.toThrow();
    expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');expect(query.mock.calls.some(([sql])=>sql==='COMMIT')).toBe(false);expect(release).toHaveBeenCalledOnce();
  });
  it('bounds retry on lock conflicts',async()=>{
    const {store,query,release}=fixture();
    query.mockImplementation(async()=>{throw Object.assign(new Error('Lock conflict'),{code:'40P01'});});
    await expect(store.transaction(tx=>tx.account(actor))).rejects.toThrow('Lock conflict');expect(release).toHaveBeenCalledTimes(3);
  });
});
