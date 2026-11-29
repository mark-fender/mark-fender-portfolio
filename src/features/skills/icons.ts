import type { IconType } from 'react-icons';
import { GiBearFace } from 'react-icons/gi';
import {
  SiAngular,
  SiChakraui,
  SiCss,
  SiDocker,
  SiFramer,
  SiGit,
  SiGitlab,
  SiHtml5,
  SiJavascript,
  SiJest,
  SiMobxstatetree,
  SiNextdotjs,
  SiReact,
  SiReacthookform,
  SiReactivex,
  SiReactquery,
  SiRedux,
  SiStyledcomponents,
  SiTailwindcss,
  SiTypescript,
  SiVite,
  SiVitest,
  SiWebpack,
  SiZod,
} from 'react-icons/si';
import { TbApi, TbMasksTheater, TbPlugConnected } from 'react-icons/tb';

// Every skill the CMS lists needs an icon here: the Skills section fails the build otherwise.
export const skillIcons = {
  TypeScript: SiTypescript,
  JavaScript: SiJavascript,
  HTML: SiHtml5,
  CSS: SiCss,
  React: SiReact,
  'Next.js': SiNextdotjs,
  Angular: SiAngular,
  'MobX-State-Tree': SiMobxstatetree,
  'TanStack Query': SiReactquery,
  Zustand: GiBearFace,
  Redux: SiRedux,
  RxJS: SiReactivex,
  'React Hook Form': SiReacthookform,
  Zod: SiZod,
  REST: TbApi,
  WebSocket: TbPlugConnected,
  'Tailwind CSS': SiTailwindcss,
  'Chakra UI': SiChakraui,
  'Styled Components': SiStyledcomponents,
  'Framer Motion': SiFramer,
  Playwright: TbMasksTheater,
  Vitest: SiVitest,
  Jest: SiJest,
  Vite: SiVite,
  Webpack: SiWebpack,
  Git: SiGit,
  Docker: SiDocker,
  'GitLab CI': SiGitlab,
} satisfies Record<string, IconType>;

export type SkillName = keyof typeof skillIcons;

export const isSkillName = (name: string): name is SkillName => Object.hasOwn(skillIcons, name);
