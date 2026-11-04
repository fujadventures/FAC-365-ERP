import 'server-only';

/**
 * Legacy (bootstrap) account credentials.
 *
 * These were previously stored as plaintext inside `src/data/users.ts`, which is
 * imported by client components and therefore shipped every password to the
 * browser bundle. Passwords now live only in this server-only module, and only
 * as bcrypt hashes.
 *
 * Migration note: rotate these accounts after go-live. For an immediate admin
 * password change set `ERP_ADMIN_PASSWORD` in `.env.local`; the login path
 * prefers the environment value over the hash below.
 */
export const LEGACY_PASSWORD_HASHES: Record<string, string> = {
  admin: '$2b$12$G6pMv/hGIQmmvj.AvpHNlOo3t/3pHGd3OHtyNeDUR92R4QCSJKjNO',
  'omar.zain': '$2b$12$4pO7Zo3ddBvQQo4DV15Rw.eo4kmxfHaARXSslcWsJgGnDvABdqmPO',
  'mozoun.ak': '$2b$12$XUiMLPKN1RZKYhxgxNeM5eMRQfIWEmKuK6TdlJyz3IFodE48tkkLC',
  shorouq: '$2b$12$S8R3VsWiOQPWof2N4xbmnOajaf3v8xZPfj2XAI2zIudwzHJRcA89a',
  bainah: '$2b$12$XlNK4sBnp4aA1EgeK5wSJuCzZDMOFiR78oFRKh56LJCdTIeCKldTG',
  halima: '$2b$12$pgpMotf0G9yScURu4uP7f.XKfh2OgEe.Xg1Zal6139Qs3uqgVe5XK',
  ramy: '$2b$12$Zqcwt3bxW7NV//1UX8KNTOx7z7AwL8nQxYLWugypiKETXpChZkONi',
  'h.alkendi': '$2b$12$VWpghPO3ByDO53JYSdQdg.UdjiPok/I4T/5vOjW7uJ9lftip4kaMi',
  asma: '$2b$12$gU9iBempzGV/AfmY7dCAG.psO63fJUIF6tLH70Kiellwq6HWItrY6',
  arshed: '$2b$12$OV336BH7i0498yQWcc2.VeUVjhIucOkkBoPwEai8Zcx9WWTT54Zga',
  'a.alkeilani': '$2b$12$FECXmMVgbxeGIC.S3IFSjuH5CwQIb9xPH6/QmaLnShjAXAa57h3Bq',
  diaa: '$2b$12$EKDc/oBD3iD7Z/ptjp0pSuBxLOrvgLXqhYYmC84h75BL0kA9Xx4lK',
  'omar.az': '$2b$12$vMfFHxXFguVo50G7KniIZef0Ber2tulrALq3oI8yZCTGn0Ed8pNtW',
  'm.abubaker': '$2b$12$8BF/Bsh30eqhx1GvwK7nm.YSaOgq8oR0T4GnYQO/d2gJkY2lpfIVu',
  'm.bakhsh': '$2b$12$/ktolJmRbVDZDoLuZDfgy.j/1YyX9RLD0lOypQI.sLCKA1VM8zLsO',
  hitham: '$2b$12$yzLXzpphC9CmAHj3EELHxu134UgQyqnV/1Oj3l.yFFN8xyK2JEUxC',
  abdelrahman: '$2b$12$7X.FjZLs1RYRLLjpT7AUE.h/7ZuXaR3YyOwrqwShFVanpFPFvwrHG',
  's.alhefeti': '$2b$12$Jb5dW2wO3e6WJAJ9AmEiAu65otovZu93tFmAE0a0pXnyw2wOZmNcm',
  'mateen.a': '$2b$12$yq6tiLz.LJDFonWLeNnZae5Ph0ktrGssYzKXjpQrl1PlaTCfO4TJ6',
  salimaldhanhani: '$2b$12$t21OE3JXDM5PD7mmL9p73.M2HUpYRv37r0c23RExNj8iLEOYGpRpG',
  aliabdulla: '$2b$12$d86KE6uxdlWIgOzBAS4yqOsTQzk.fmUKNVnYQT7eZeKe2Z.4/KdWu',
  'm.alsereidi': '$2b$12$pU86KI3Ja993In5.YMuzuuifZDvKskUT0mkWY8ffnFFnEyBSZx5uS',
};

/**
 * Environment override for the bootstrap administrator password.
 * Returns null when no override is configured so the stored hash is used.
 */
export function adminPasswordOverride(): string | null {
  const value = process.env.ERP_ADMIN_PASSWORD;
  return value && value.length >= 8 ? value : null;
}
