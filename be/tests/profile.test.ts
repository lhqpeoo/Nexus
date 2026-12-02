import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { compare, hash } from 'bcryptjs';
import request from 'supertest';
import { ProfileService } from '../src/modules/iam/profile-service.js';
import { changePasswordDto, profileUpdateDto } from '../src/modules/iam/profile-dto.js';
import type { ProfileAccount, ProfileActor, ProfileStore, ProfileTx } from '../src/modules/iam/profile-types.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';
import { MemoryStore } from './memory-store.js';

const meta = {ip:'127.0.0.1',userAgent:'test',traceId:'profile-test'};
const actor: ProfileActor = {userId:'1',sessionId:'1'};
const update = {fullName:'Nguyễn Thị Bình',gender:'FEMALE' as const,dateOfBirth:'1998-02-28',
  address:{recipientName:'Nguyễn Thị Bình',phone:'0901234567',addressLine:'12 Đường Nguyễn Huệ',ward:'',district:'',province:'TP Hồ Chí Minh'}};
const passwordInput = {currentPassword:'CurrentPass1',newPassword:'NewPassword2',confirmPassword:'NewPassword2'};
let originalHash: string;
class ProfileMemoryStore implements ProfileStore {
  account: ProfileAccount | null = {profile:{userId:'1',username:'buyer',fullName:'Nguyễn Văn An',email:'buyer@example.invalid',
    phone:'0901234567',identityNumber:'123456789',gender:'UNSPECIFIED',dateOfBirth:null,address:null},
    passwordHash:'',roles:['BUYER'],permissions:['AUTH.LOGIN','PROFILE.VIEW','PROFILE.UPDATE','PROFILE.CHANGE_PASSWORD']};
  policy = true; revoked = false; failAudit = false; records: string[] = [];
  async transaction<T>(work: (tx: ProfileTx) => Promise<T>): Promise<T> {
    const snapshot = structuredClone({account:this.account,revoked:this.revoked,records:this.records});
    const tx: ProfileTx = {
      account:async a => a.userId==='1' && a.sessionId==='1' && !this.revoked ? this.account : null,
      standardPasswordPolicy:async()=>this.policy,
      update:async(_id,input)=>{ this.account!.profile={...this.account!.profile,...structuredClone(input)}; },
      changePassword:async(_id,value)=>{this.account!.passwordHash=value;this.revoked=true;},
      record:async(_id,action,event)=>{if(this.failAudit)throw new Error('Audit failed');this.records.push(action,event);},
    };
    try {return await work(tx);} catch(e) {Object.assign(this,snapshot);throw e;}
  }
}
let store: ProfileMemoryStore; let service: ProfileService;
beforeAll(async()=>{logger.level='silent';originalHash=await hash(passwordInput.currentPassword,4);});
beforeEach(()=>{store=new ProfileMemoryStore();store.account!.passwordHash=originalHash;service=new ProfileService(store);});

describe('Buyer own profile domain',()=>{
  it('returns the full Unicode profile without a password hash',async()=>{
    const profile=await service.get(actor);expect(profile.fullName).toBe('Nguyễn Văn An');expect(profile).not.toHaveProperty('passwordHash');
  });
  it('saves Unicode fields and a default address with audit and event',async()=>{
    const profile=await service.update(actor,update,meta);expect(profile).toMatchObject(update);
    expect(profile.email).toBe('buyer@example.invalid');expect(store.records).toEqual(['PROFILE.UPDATE','UserUpdated']);
  });
  it.each(['PROFILE.VIEW','PROFILE.UPDATE','PROFILE.CHANGE_PASSWORD'])('denies missing %s permission',async permission=>{
    store.account!.permissions=store.account!.permissions.filter(p=>p!==permission);
    const run=permission==='PROFILE.VIEW'?service.get(actor):permission==='PROFILE.UPDATE'?service.update(actor,update,meta):service.changePassword(actor,passwordInput,meta);
    await expect(run).rejects.toMatchObject({status:403});expect(store.records).toEqual([]);
  });
  it.each(['SELLER','ADMIN','SUPPORT'])('does not expose Buyer-only operations to %s without BUYER',async role=>{
    store.account!.roles=[role];await expect(service.get(actor)).rejects.toMatchObject({status:403});
  });
  it('rejects another user, revoked session and unavailable account',async()=>{
    await expect(service.update({...actor,userId:'2'},update,meta)).rejects.toMatchObject({status:401});
    store.revoked=true;await expect(service.get(actor)).rejects.toMatchObject({status:401});
    store.revoked=false;store.account=null;await expect(service.get(actor)).rejects.toMatchObject({status:401});
  });
  it('rolls back profile when audit fails',async()=>{
    store.failAudit=true;await expect(service.update(actor,update,meta)).rejects.toThrow('Audit failed');
    expect(store.account!.profile.fullName).toBe('Nguyễn Văn An');expect(store.account!.profile.address).toBeNull();
  });
  it('verifies old password, hashes the replacement and revokes sessions',async()=>{
    await service.changePassword(actor,passwordInput,meta);
    expect(await compare(passwordInput.newPassword,store.account!.passwordHash)).toBe(true);
    expect(store.account!.passwordHash).not.toBe(passwordInput.newPassword);expect(store.revoked).toBe(true);
    expect(store.records).toEqual(['PROFILE.CHANGE_PASSWORD','UserPasswordChanged']);
    await expect(service.get(actor)).rejects.toMatchObject({status:401});
  });
  it('rejects the wrong current password without changing anything',async()=>{
    await expect(service.changePassword(actor,{...passwordInput,currentPassword:'WrongPassword1'},meta)).rejects.toMatchObject({code:'CURRENT_PASSWORD_INVALID'});
    expect(store.account!.passwordHash).toBe(originalHash);expect(store.revoked).toBe(false);expect(store.records).toEqual([]);
  });
  it('rejects password reuse and incompatible policy',async()=>{
    await expect(service.changePassword(actor,{...passwordInput,newPassword:passwordInput.currentPassword,confirmPassword:passwordInput.currentPassword},meta)).rejects.toMatchObject({code:'PASSWORD_REUSED'});
    store.policy=false;await expect(service.changePassword(actor,passwordInput,meta)).rejects.toMatchObject({status:503});
  });
  it('rolls back password and revocations if audit fails',async()=>{
    store.failAudit=true;await expect(service.changePassword(actor,passwordInput,meta)).rejects.toThrow('Audit failed');
    expect(store.account!.passwordHash).toBe(originalHash);expect(store.revoked).toBe(false);
  });
  it('strictly rejects ownership injection, read-only email, impossible and future dates',()=>{
    for(const input of [{...update,userId:'2'},{...update,email:'new@example.invalid'},{...update,dateOfBirth:'2025-02-30'},
      {...update,dateOfBirth:'2999-01-01'},{...update,fullName:' '},{...update,address:{...update.address,phone:'invalid'}}])
      expect(profileUpdateDto.safeParse(input).success).toBe(false);
  });
  it('rejects weak, mismatched and multibyte-overlong passwords',()=>{
    for(const input of [{...passwordInput,newPassword:'weak'},{...passwordInput,confirmPassword:'OtherPassword3'},
      {...passwordInput,newPassword:'Aa1'+'ắ'.repeat(30),confirmPassword:'Aa1'+'ắ'.repeat(30)}])
      expect(changePasswordDto.safeParse(input).success).toBe(false);
  });
});

describe('Profile HTTP contracts',()=>{
  async function fixture() {
    const authStore=new MemoryStore(originalHash);
    const auth=new AuthService(authStore,new AccessTokens('profile-test-secret-'.repeat(5)));
    const session=await auth.login('buyer',passwordInput.currentPassword,meta);
    const app=createApp(auth,{origin:'http://localhost:8443',secure:false,profile:service});
    return {app,session,authStore};
  }
  it('requires authentication and returns a safe envelope',async()=>{
    const {app,session}=await fixture();
    const denied=await request(app).get('/api/v1/profile');expect(denied.status).toBe(401);expect(denied.body.statusCode).toBe(401);
    const ok=await request(app).get('/api/v1/profile').auth(session.accessToken,{type:'bearer'});
    expect(ok.status).toBe(200);expect(ok.body).toMatchObject({statusCode:200,data:{userId:'1',email:'buyer@example.invalid'}});
    expect(ok.body.traceId).toBeTruthy();expect(JSON.stringify(ok.body)).not.toContain(originalHash);
  });
  it('rejects mutation without origin and rejects extra properties with field errors',async()=>{
    const {app,session}=await fixture();
    const csrf=await request(app).patch('/api/v1/profile').auth(session.accessToken,{type:'bearer'}).send(update);
    expect(csrf.status).toBe(403);
    const invalid=await request(app).patch('/api/v1/profile').auth(session.accessToken,{type:'bearer'})
      .set('Origin','http://localhost:8443').set('X-Nexus-Request','1').send({...update,userId:'2'});
    expect(invalid.status).toBe(400);expect(invalid.body.errors).toHaveLength(1);
  });
  it('saves through the authenticated identity and preserves email',async()=>{
    const {app,session}=await fixture();
    const result=await request(app).patch('/api/v1/profile').auth(session.accessToken,{type:'bearer'})
      .set('Origin','http://localhost:8443').set('X-Nexus-Request','1').send(update);
    expect(result.status).toBe(200);expect(result.body.data.fullName).toBe(update.fullName);expect(result.body.data.email).toBe('buyer@example.invalid');
  });
  it('clears the refresh cookie after a successful password change',async()=>{
    const {app,session}=await fixture();
    const result=await request(app).post('/api/v1/profile/change-password').auth(session.accessToken,{type:'bearer'})
      .set('Origin','http://localhost:8443').set('X-Nexus-Request','1').send(passwordInput);
    expect(result.status).toBe(200);expect(result.body.data).toBeNull();expect(result.headers['set-cookie'][0]).toContain('nexus_refresh=;');
    expect(store.revoked).toBe(true);
  });
});
