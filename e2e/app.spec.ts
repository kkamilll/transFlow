import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context }) => {
  // no traffic to OpenStreetMap and OSRM from tests
  await context.route((url) => url.hostname !== '127.0.0.1', (route) => route.abort());
});

test('od nowego zlecenia do opłaconej faktury', async ({ page, context }) => {
  await page.goto('/#orders');
  await page.getByRole('button', { name: 'Nowe zlecenie' }).click();
  const order = page.getByRole('dialog');
  await order.getByLabel('Klient *').fill('Testowy Klient');
  await order.getByLabel('Załadunek *').fill('Poznań, PL');
  await order.getByLabel('Rozładunek *').fill('Gdańsk, PL');
  await order.getByLabel('Stawka').fill('2000');
  await order.getByLabel('Status').selectOption({ label: 'Dostarczone' });
  await order.getByRole('button', { name: 'Zapisz' }).click();
  await expect(order).toBeHidden();

  await page.getByRole('button', { name: /^Wszystkie/ }).click();
  await page.getByRole('row', { name: /Testowy Klient/ }).getByRole('button', { name: 'Wystaw fakturę' }).click();
  const form = page.getByRole('dialog');
  await expect(form.getByLabel('Nazwa *')).toHaveValue('Testowy Klient');
  await form.getByLabel('VAT', { exact: true }).selectOption('23');
  await form.getByRole('button', { name: 'Wystaw' }).click();
  await expect(form).toBeHidden();

  await page.goto('/#invoices');
  const row = page.getByRole('row', { name: /Testowy Klient/ });
  await expect(row).toContainText(/2\s460,00/);
  const [print] = await Promise.all([context.waitForEvent('page'), row.getByRole('button', { name: 'Podgląd / PDF' }).click()]);
  await expect(print.getByText('Faktura VAT')).toBeVisible();
  await expect(print.getByText('Testowy Klient')).toBeVisible();

  await row.getByRole('button', { name: 'Oznacz jako opłaconą' }).click();
  await page.getByRole('button', { name: /^Wszystkie/ }).click();
  await expect(row.getByRole('button', { name: 'Cofnij płatność' })).toBeVisible();
});

test('edycja kosztu zostaje po odświeżeniu strony', async ({ page }) => {
  await page.goto('/#costs');
  await page.getByRole('button', { name: 'Dodaj koszt' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Kwota netto (zł) *').fill('111');
  await form.getByLabel('Opis').fill('Stacja testowa');
  await form.getByRole('button', { name: 'Zapisz' }).click();
  await expect(form).toBeHidden();

  const row = page.getByRole('row', { name: /Stacja testowa/ });
  await row.getByRole('button', { name: 'Edytuj' }).click();
  await expect(form.getByLabel('Kwota netto (zł) *')).toHaveValue('111');
  await form.getByLabel('Kwota netto (zł) *').fill('222');
  await form.getByRole('button', { name: 'Zapisz' }).click();
  await expect(form).toBeHidden();

  await page.reload();
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('222');
});

test('kierowca widzi swoje zlecenia, bez stawek i menu biura', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Widok:').selectOption({ label: 'Kierowca' });
  await expect(page.getByRole('heading', { name: 'Moje zlecenia' })).toBeVisible();
  await expect(page.getByText('Faktury')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/\d\s*(zł|€)/);
  // nothing wider than the phone screen
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
