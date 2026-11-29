import type { IconType } from 'react-icons';
import { FaGithub, FaInstagram, FaLinkedin } from 'react-icons/fa6';
import type { SocialLabel } from '@/content/site';

export const socialIcons: Record<SocialLabel, IconType> = {
  LinkedIn: FaLinkedin,
  GitHub: FaGithub,
  Instagram: FaInstagram,
};
