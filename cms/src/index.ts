import type { Core } from '@strapi/strapi';

// The site is English and Slovak. English is Strapi's default locale; Slovak is added on first boot.
const LOCALES = [{ code: 'sk', name: 'Slovak (sk)' }];

export default {
  register() {},

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    const locales = strapi.plugin('i18n').service('locales');
    for (const locale of LOCALES)
      if (!(await locales.findByCode(locale.code))) {
        await locales.create({ ...locale, isDefault: false });
        strapi.log.info(`Added the ${locale.code} locale.`);
      }
    await closeEndUserAccess(strapi);
  },
};

// The site reads the CMS with an API token and has no end users, but the users-permissions plugin
// defaults to open sign-up and gives the Public role auth routes. Turn both off on every boot: the
// plugin restores its default permissions whenever its table is empty, and its bootstrap runs first.
const closeEndUserAccess = async (strapi: Core.Strapi) => {
  const advanced = strapi.store({ type: 'plugin', name: 'users-permissions', key: 'advanced' });
  const settings = ((await advanced.get()) ?? {}) as Record<string, unknown>;
  if (settings.allow_register !== false) {
    await advanced.set({ value: { ...settings, allow_register: false } });
    strapi.log.info('Turned off users-permissions sign-up.');
  }

  const permissions = strapi.db.query('plugin::users-permissions.permission');
  const granted = await permissions.findMany({
    select: ['id'],
    where: { role: { type: { $in: ['public', 'authenticated'] } } },
  });
  for (const { id } of granted) await permissions.delete({ where: { id } });
  if (granted.length > 0)
    strapi.log.info(`Removed ${granted.length} Public and Authenticated role permissions.`);
};
