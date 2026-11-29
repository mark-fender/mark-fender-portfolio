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
  },
};
