import type { RegistrationInput } from '../src/modules/user/dto/registration.dto.js';
import type { RegistrationStore, RegistrationTx, RegistrationUser } from '../src/modules/user/types/registration.js';
import { AppError } from '../src/shared/errors.js';
import { MemoryStore } from './memory-store.js';

interface StoredToken { userId: string; digest: string; created: Date; expires: Date; revoked: boolean; consumed: boolean; otpDigest: string; attempts: number }
export class RegistrationMemoryStore implements RegistrationStore {
  policy = { allowed: true, role: 'BUYER', passwordPolicy: 'STANDARD' };
  profiles: Omit<RegistrationInput,'password'|'confirmPassword'>[] = [];
  users = new Map<string,RegistrationUser>();
  tokens: StoredToken[] = [];
  failAudit = false;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(public auth: MemoryStore) {}
  transaction<T>(work: (tx: RegistrationTx) => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const snapshot = structuredClone({ profiles: this.profiles, users: this.users, tokens: this.tokens, user: this.auth.user, audits: this.auth.audits, events: this.auth.events });
      const tx: RegistrationTx = {
        now: async () => this.auth.time,
        policy: async () => this.policy,
        createUser: async (input,passwordHash) => {
          if (this.profiles.some(row => row.username===input.username || row.email===input.email || row.phone===input.phone || row.identityNumber===input.identityNumber))
            throw new AppError(409,'ACCOUNT_EXISTS','Account already exists');
          this.profiles.push(input);
          const user = { id:'2',username:input.username,email:input.email,passwordHash,active:true,verificationRequired:true,verified:false };
          this.users.set(input.username,user);
          this.auth.user = { id:'2',username:input.username,email:input.email,name:input.name,passwordHash,status:'ACTIVE',deleted:false,failed:0,lockedUntil:null,emailVerificationRequired:true,emailVerified:false };
          if (this.failAudit) throw new Error('Audit failed');
          this.auth.audits.push('USER.CREATE'); this.auth.events.push('UserRegistered');
          return user;
        },
        pendingUser: async username => this.users.get(username.toLowerCase()) ?? null,
        pendingUserById: async userId => [...this.users.values()].find(user=>user.id===userId) ?? null,
        issueToken: async (userId,digest,minutes,otpDigest) => {
          const recent = this.tokens.filter(token => token.userId===userId && token.created.getTime()>this.auth.time.getTime()-3600000);
          if (recent.length>=5 || recent.some(token => token.created.getTime()>this.auth.time.getTime()-60000)) throw new AppError(429,'VERIFICATION_RATE_LIMITED','Wait');
          this.tokens.forEach(token => { if(token.userId===userId && !token.consumed)token.revoked=true; });
          this.tokens.push({userId,digest,created:new Date(this.auth.time),expires:new Date(this.auth.time.getTime()+minutes*60000),revoked:false,consumed:false,otpDigest,attempts:0});
        },
        verifyOtp: async (username,otpDigest) => {
          const owner = this.users.get(username.toLowerCase());
          if (!owner || !owner.active) return false;
          const token = [...this.tokens].reverse().find(row=>row.userId===owner.id && !row.revoked && !row.consumed);
          if (!token || token.revoked || token.consumed || token.expires<=this.auth.time || this.auth.user.deleted || this.auth.user.status!=='ACTIVE')return false;
          if(token.attempts>=5)return false;
          if(token.otpDigest!==otpDigest){token.attempts++;if(token.attempts>=5)token.revoked=true;return false;}
          const user = [...this.users.values()].find(row=>row.id===token.userId);
          if(!user || user.verified)return false;
          token.consumed=true; user.verified=true; this.auth.user.emailVerified=true;
          if(this.failAudit)throw new Error('Audit failed');
          this.auth.audits.push('USER.EMAIL.VERIFY');return true;
        },
      };
      try { return await work(tx); }
      catch(error) { this.profiles=snapshot.profiles;this.users=snapshot.users;this.tokens=snapshot.tokens;this.auth.user=snapshot.user;this.auth.audits=snapshot.audits;this.auth.events=snapshot.events;throw error; }
    });
    this.queue=run.catch(()=>undefined);return run;
  }
}
