import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import course from './course.json';

const db = new PrismaClient();
const exercise = z.tuple([z.enum(['choice','build','gap']), z.string(), z.string(), z.string(), z.string()]).rest(z.string());
const units = z.array(z.object({
  title:z.string(), description:z.string(), level:z.string(),
  lessons:z.array(z.tuple([z.string(), z.array(exercise).min(3)]))
})).parse(course);

try {
  let total = 0;
  for (const [u, unit] of units.entries()) {
    const header = {title:unit.title, description:unit.description, requiredLevel:unit.level, order:u};
    await db.$transaction(async tx => {
      await tx.unit.upsert({where:{id:u}, create:{id:u,...header}, update:header});
      for (const [l, [title, questions]] of unit.lessons.entries()) {
        const id = u*100+l+1;
        const data = {unitId:u, title, order:l+1, isDiagnostic:u===0, xpReward:u===0?20:(l===5?45:30)};
        await tx.level.upsert({where:{id},create:{id,...data},update:data});
        for (const [i,[type,prompt,choices,answer,explanation,difficulty]] of questions.entries()) {
          const options = choices.split(' | ');
          const correct = type==='build' ? answer.split(' ') : answer;
          const valid = typeof correct==='string' ? options.length===4 && options.includes(correct) :
            JSON.stringify([...correct].sort())===JSON.stringify([...options].sort());
          if (!valid) throw new Error(`Invalid options in ${title}, question ${i+1}`);
          const q = {levelId:id,order:i+1,type,prompt,optionsJson:options,correctAnswerJson:correct,explanation,
            difficulty:difficulty ?? (u===0?['A1','A2','B2'][l]:unit.level)};
          const qid = id*100+i+1;
          await tx.question.upsert({where:{id:qid},create:{id:qid,...q},update:q});
          total++;
        }
      }
    },{timeout:60000});
  }
  console.log(`Seeded ${units.length} units, ${units.reduce((n,u)=>n+u.lessons.length,0)} lessons, ${total} questions.`);
} finally { await db.$disconnect(); }
