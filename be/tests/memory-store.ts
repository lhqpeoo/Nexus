import type { ActiveRoleRow, AuthEvent, AuthStore, AuthTx, UserRow, Principal, Policy, SessionRow, RefreshRow } from '../src/modules/user/types/auth.js';
export class MemoryStore implements AuthStore {
  user: UserRow;
  roles = ['BUYER']; permissions = ['AUTH.LOGIN', 'AUTH.LOGOUT', 'PROFILE.VIEW'];
  rolePermissions = new Map<string, string[]>();
  policy: Policy = { sessionMinutes: 30, accessMinutes: 60, maxAttempts: 5 };
  time = new Date(); sessions = new Map<string, SessionRow>(); tokens = new Map<string, RefreshRow>();
  audits: string[] = []; events: string[] = []; attempts: boolean[] = []; failAudit = false;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(passwordHash: string) { this.user = { id: '1', username: 'buyer', name: 'Nguyễn Văn An', email: 'buyer@example.invalid', passwordHash, status: 'ACTIVE', deleted: false, failed: 0, lockedUntil: null }; }
  async refreshSession(hash: string) { return this.tokens.get(hash)?.sessionId ?? null; }
  async transaction<T>(work: (tx: AuthTx)=>Promise<T>): Promise<T> {
    const run = this.queue.then(async()=>{
      const snapshot=structuredClone({user:this.user,sessions:this.sessions,tokens:this.tokens,audits:this.audits,events:this.events,attempts:this.attempts});
      const priority = ['BUYER', 'SELLER', 'SUPPORT', 'ADMIN'];
      const activePermissions = (role: string) => this.rolePermissions.get(role) ?? this.permissions;
      const eligibleRoles = (): ActiveRoleRow[] => this.roles
        .filter((role) => activePermissions(role).includes('AUTH.LOGIN'))
        .sort((a, b) => {
          const aPriority = priority.indexOf(a);
          const bPriority = priority.indexOf(b);
          return (aPriority < 0 ? priority.length : aPriority) - (bPriority < 0 ? priority.length : bPriority)
            || a.localeCompare(b);
        })
        .map((code) => ({ id: code, code }));
      const principal = (activeRoleId: string | null): Principal => {
        const activeRole = this.roles.includes(activeRoleId ?? '') ? activeRoleId : null;
        return {
          id: this.user.id,
          username: this.user.username,
          name: this.user.name,
          email: this.user.email,
          roles: [...this.roles],
          availableRoles: eligibleRoles().map((role) => role.code),
          activeRole,
          permissions: activeRole ? [...activePermissions(activeRole)] : [],
        };
      };
      const tx: AuthTx = {
        now: async()=>this.time, policy: async()=>this.policy,
        userByUsername: async(name)=>name===this.user.username?this.user:null,
        userById: async(id)=>id===this.user.id?this.user:null,
        eligibleRoles: async()=>eligibleRoles(),
        principal: async(_user, activeRoleId)=>principal(activeRoleId),
        failedLogin:async(_user,max,minutes)=>{if(this.user.lockedUntil&&this.user.lockedUntil<=this.time)this.user.failed=0;this.user.failed++;this.user.lockedUntil=this.user.failed>=max?new Date(this.time.getTime()+minutes*60000):null;},
        loginAttempt:async(_id,_name,success)=>{this.attempts.push(success);},
        newSession:async(input)=>{const id=String(this.sessions.size+1);this.sessions.set(id,{id,userId:input.userId,activeRoleId:input.activeRoleId,expiresAt:input.expiresAt,revoked:false});this.tokens.set(input.refreshHash,{id:String(this.tokens.size+1),userId:input.userId,sessionId:id,expiresAt:input.expiresAt,revoked:false});this.user.failed=0;this.user.lockedUntil=null;return id;},
        session:async(id)=>this.sessions.get(id)??null,refresh:async(hash)=>this.tokens.get(hash)??null,
        setActiveRole:async(sessionId,activeRoleId)=>{const session=this.sessions.get(sessionId);if(!session)throw new Error('Session not found');session.activeRoleId=activeRoleId;},
        extendSession:async(sessionId,expiresAt)=>{this.sessions.get(sessionId)!.expiresAt=expiresAt;},
        rotate:async(id,session,hash)=>{const old=[...this.tokens.values()].find(t=>t.id===id)!;old.revoked=true;this.tokens.set(hash,{id:String(this.tokens.size+1),sessionId:session.id,userId:session.userId,expiresAt:session.expiresAt,revoked:false});},
        revoke:async(id)=>{const s=this.sessions.get(id);if(s)s.revoked=true;for(const token of this.tokens.values())if(token.sessionId===id)token.revoked=true;},
        audit:async(_uid,action,_sid,_meta,event?:AuthEvent)=>{if(this.failAudit)throw new Error('Audit write failed');this.audits.push(action);if(event)this.events.push(event);}
      };
      try{return await work(tx);}catch(error){Object.assign(this,snapshot);throw error;}
    });
    this.queue=run.catch(()=>undefined);return run;
  }
}
