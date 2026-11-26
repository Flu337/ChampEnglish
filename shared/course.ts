export const brand = 'Engy';
export const levelNames: Record<string,string> = {
  A1: 'Beginner', A2: 'Elementary', B1: 'Intermediate', B2: 'Upper-Intermediate'
};
export const placementUnit = (level:string|null) => ({A1:1,A2:2,B1:3,B2:4}[level ?? ''] ?? 1);
export type RewardKind = 'heart'|'pass';
export interface Profile {
  name:string; englishLevel:string|null; diagnosticCompleted:number; xp:number; streak:number;
  hearts:number; nextHeartAt:string|null; proUntil:string|null; isPro:boolean; freeLessonPasses:number;
}
export interface MapLevel {
  id:number; title:string; order:number; isDiagnostic:boolean; xpReward:number; count:number;
  status:'done'|'open'|'locked'|'active'; score:number|null;
}
export interface MapUnit {
  id:number; title:string; description:string; order:number; requiredLevel:string; levels:MapLevel[];
}
export interface Dashboard {
  user:Profile; units:MapUnit[]; recommendedId:number|null;
  config:{price:number;blockId:string};
}
export interface Task {id:number; type:'choice'|'gap'|'build'; prompt:string; options:string[]; difficulty:string}
export interface Session {id:string; levelId:number; title:string; diagnostic:boolean; index:number; total:number; question:Task}
export interface Finish {score:number; xp:number; placement:string|null}
export interface Reply {
  questionId:number; correct:boolean; solution:string; explanation:string;
  next:Session|null; finish:Finish|null; hearts:number; needsHeart:boolean;
}
export interface Ranking {name:string; xp:number; me:boolean}
