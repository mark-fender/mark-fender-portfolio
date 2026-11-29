import { getRoles } from '../src/content/experience';
import { getNowCard } from '../src/content/now';
import { getProjects } from '../src/content/projects';
import { getProfile } from '../src/content/site';
import { getSkillGroups } from '../src/content/skills';

// The server under test is built from the CMS snapshot (CMS_SOURCE=fixture in playwright.config.ts),
// so the specs read the same snapshot to know what the pages should show.
process.env.CMS_SOURCE = 'fixture';

export const loadContent = async () => {
  const [profile, projects, skillGroups, roles, nowCard] = await Promise.all([
    getProfile(),
    getProjects(),
    getSkillGroups(),
    getRoles(),
    getNowCard(),
  ]);
  return { profile, projects, skillGroups, roles, nowItems: nowCard.items };
};
