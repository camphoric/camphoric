/**
 * Component e2e (SPEC §12, DR-28) — drives the Storybook stories so the real form
 * engine, templating pipeline, data table, and admin widgets are exercised in a
 * browser, with no backend. Runs on desktop and mobile projects.
 */

import { expect, type Page, test } from '@playwright/test';

import { STORYBOOK_URL } from '../playwright.config';

/**
 * For an admin screen's test whose unit test already checks the same thing, and
 * which depends on nothing about the screen or browser: it runs on Desktop
 * Chrome only (playwright.config.ts). Public registration's run everywhere.
 */
const DESKTOP_ONLY = { tag: '@desktop-only' };

/** Open a story on its own (Storybook's iframe, without the Storybook UI). */
const story = (id: string) => `${STORYBOOK_URL}/iframe.html?id=${id}&viewMode=story`;

/**
 * Type into the phone widget a key at a time, as a person does. On Android the
 * widget's formatter moves the cursor in a timeout (an Android caret fix in
 * input-format), which keys sent with no delay at all can outrun.
 */
const PHONE_TYPING = { delay: 50 };

/** The story's table rows (Storybook's page also holds a hidden placeholder table). */
const tableRows = (page: Page) => page.locator('#storybook-root tbody tr');

/** Whether an element's content is wider than it is (this build has no DOM types). */
const overflows = (el: { scrollWidth: number; clientWidth: number }) =>
  el.scrollWidth > el.clientWidth;

test.describe('Form engine', () => {
  test('renders the custom widgets through JsonSchemaForm', async ({ page }) => {
    await page.goto(story('json-schema-form--all-widgets'));
    await expect(page.locator('form').first()).toBeVisible();
    await expect(page.locator('form input, form select, form textarea').first()).toBeVisible();
  });

  test('checkboxes save the choices in the order they are listed', async ({ page }) => {
    await page.goto(story('checkboxes--days'));
    await page.getByLabel('Fri Jan 1').check();
    await page.getByLabel('Sun Jan 3').check();
    await page.getByLabel('Sat Jan 2').check();

    const saved: unknown = JSON.parse((await page.getByTestId('form-data').textContent()) ?? '{}');
    expect(saved).toEqual({ attendance: ['Fri Jan 1', 'Sat Jan 2', 'Sun Jan 3'] });
  });

  test('a short address asks for the ZIP first and saves only it and the city', async ({
    page,
  }) => {
    const saved = async () =>
      JSON.parse((await page.getByTestId('form-data').textContent()) ?? '{}') as unknown;
    const zip = page.getByRole('textbox', { name: 'ZIP code or Postal Code' });
    const city = page.getByRole('combobox', { name: 'City' });

    await page.goto(story('short-address--empty'));
    await zip.focus();
    await page.keyboard.press('Tab');
    await expect(city).toBeFocused();

    await zip.fill('95');
    await city.fill('Mendocino');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(zip).toHaveAttribute('aria-invalid', 'true');
    await zip.fill('95460');
    await expect.poll(saved).toEqual({ short_address: { city: 'Mendocino', zip_code: '95460' } });

    // Data saved with a full address keeps only the city and ZIP once edited.
    await page.goto(story('short-address--from-a-full-address'));
    await city.fill('Fort Bragg');
    await expect.poll(saved).toEqual({ short_address: { city: 'Fort Bragg', zip_code: '95460' } });
  });

  test('phone keeps the country when filled all at once, as autofill does', async ({ page }) => {
    await page.goto(story('phone-input--empty'));
    const phone = page.getByRole('textbox', { name: 'Phone' });
    const country = page.getByRole('button', { name: /country/i });
    const saved = async () =>
      JSON.parse((await page.getByTestId('form-data').textContent()) ?? '{}') as unknown;

    // fill() sets the whole value at once, as autofill does.
    await phone.fill('(202) 555-1234');
    await expect.poll(saved).toEqual({ phone: '+12025551234' });
    await expect(country).toHaveAttribute('data-country', 'US');

    await phone.fill('+44 20 7946 0958');
    await expect.poll(saved).toEqual({ phone: '+442079460958' });
    await expect(country).toHaveAttribute('data-country', 'GB');

    // A French number saved without its +33, filled into a field in the US,
    // can't be a US one.
    await page.goto(story('phone-input--empty'));
    await expect(country).toHaveAttribute('data-country', 'US');
    await phone.fill('06 12 34 56 78');
    await expect.poll(saved).toEqual({ phone: '+10612345678' });
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(
      page.getByText('Please check this phone number, or choose its country from the list').first(),
    ).toBeVisible();
  });

  test("phone reads a national number by its country's rules", async ({ page }) => {
    const saved = async () =>
      JSON.parse((await page.getByTestId('form-data').textContent()) ?? '{}') as unknown;

    // A field that starts in the UK drops the national 0.
    await page.goto(story('phone-input--united-kingdom'));
    await page.getByRole('textbox', { name: 'Phone' }).fill('020 7946 0958');
    await expect.poll(saved).toEqual({ phone: '+442079460958' });

    // A country picked from the list, found by its name.
    await page.goto(story('phone-input--empty'));
    const country = page.getByRole('button', { name: /country/i });
    await country.click();
    await page.getByRole('textbox', { name: 'Search countries' }).fill('ireland');
    await page.getByRole('option', { name: /Ireland/ }).click();
    await expect(country).toHaveAttribute('data-country', 'IE');
    // Its flag is served by the app itself.
    const flag = country.locator('xpath=..').locator('img');
    await expect
      .poll(() => flag.evaluate((image: { naturalWidth: number }) => image.naturalWidth))
      .toBeGreaterThan(0);
    const phone = page.getByRole('textbox', { name: 'Phone' });
    await expect(phone).toBeFocused();
    await phone.pressSequentially('085 123 4567', PHONE_TYPING);
    await expect.poll(saved).toEqual({ phone: '+353851234567' });
  });

  test('a required phone with a dial code alone is required', async ({ page }) => {
    await page.goto(story('phone-input--required'));
    await page.getByRole('textbox', { name: /Phone/ }).pressSequentially('+44', PHONE_TYPING);
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText('This field is required').first()).toBeVisible();
  });

  test('a phone number cut short asks for the whole number', async ({ page }) => {
    await page.goto(story('phone-input--cut-short'));
    const phone = page.getByRole('textbox', { name: /Phone/ });
    await expect(phone).toHaveValue('+1 707');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText('Please enter the whole phone number').first()).toBeVisible();

    await phone.press('End');
    await phone.pressSequentially('3975275', PHONE_TYPING);
    await expect(page.getByText('Please enter the whole phone number')).toHaveCount(0);
    await expect(phone).toHaveValue('+1 707 397 5275');
  });

  test('a number field keeps to its schema without changing the answer', async ({ page }) => {
    const saved = async () =>
      JSON.parse((await page.getByTestId('form-data').textContent()) ?? '{}') as unknown;

    await page.goto(story('number-widget--donation'));
    // Its description is markdown, like every field's.
    await expect(page.getByRole('link', { name: 'our website' })).toBeVisible();
    const donation = page.getByRole('textbox', { name: 'Donation' });
    // A minimum of 0: the minus sign can't be typed.
    await donation.pressSequentially('-10');
    await donation.blur();
    await expect(donation).toHaveValue('$10');
    await expect.poll(saved).toEqual({ donation: 10 });

    await page.goto(story('number-widget--limits'));
    const count = page.getByRole('textbox', { name: 'Count' });
    // Below the minimum: kept as typed (not clamped), and rejected on submit.
    await count.pressSequentially('3');
    await count.blur();
    await expect(count).toHaveValue('3');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText('Please enter 5 or more').first()).toBeVisible();
  });

  test('a table wider than a phone scrolls in its own box, not the page', async ({
    page,
    browserName,
  }) => {
    await page.goto(story('json-schema-form--wide-table'));
    const boxes = page.locator('#storybook-root .md-table-scroll');
    await expect(boxes).toHaveCount(2);

    // The page keeps to the screen's width, so it never scrolls sideways
    expect(await page.locator('html').evaluate(overflows)).toBe(false);

    // On a phone the tables are wider than their boxes, which scroll instead,
    // from the keyboard too; a box that doesn't scroll adds no tab stop
    const scrolling = page.getByRole('group', { name: 'Table, scrolls sideways' });
    if ((page.viewportSize()?.width ?? 1280) < 768) {
      for (const box of await boxes.all()) {
        expect(await box.evaluate(overflows)).toBe(true);
      }
      await expect(scrolling).toHaveCount(2);
      const first = scrolling.first();
      await first.focus();
      await expect(first).toBeFocused();
      // (Playwright's WebKit scrolls nothing with the arrow keys, not even the page)
      if (browserName === 'chromium') {
        await page.keyboard.press('ArrowRight');
        await expect
          .poll(() => first.evaluate((el: { scrollLeft: number }) => el.scrollLeft))
          .toBeGreaterThan(0);
      }

      // Widened until the table fits (a tablet turned), the box keeps its focus
      await page.setViewportSize({ width: 1280, height: 800 });
      await expect.poll(() => first.evaluate(overflows)).toBe(false);
      await expect(first).toBeFocused();
    } else {
      await expect(scrolling).toHaveCount(0);
      await expect(boxes.and(page.locator('[tabindex]'))).toHaveCount(0);
    }

    // A tap on the button lands on the button, not on a field beside it
    await page.getByRole('button', { name: 'Continue to payment' }).click({ trial: true });
  });
});

test.describe('Data table', () => {
  test('sorts, filters, and stays usable on small screens', async ({ page }) => {
    await page.goto(story('data-table--basic'));
    const rows = tableRows(page);
    await expect(rows.first()).toBeVisible();

    // Sort by name ascending → an "Abby …" row sorts first.
    await page.getByRole('columnheader', { name: 'Name' }).click();
    await expect(rows.first()).toContainText('Abby');

    // Global fuzzy filter narrows to the matching rows.
    await page.getByPlaceholder(/search/i).fill('Xander');
    await expect(rows).toHaveCount(8);
    await expect(rows.first()).toContainText('Xander');
  });

  test('pages through a table whose state is in the URL', DESKTOP_ONLY, async ({ page }) => {
    await page.goto(story('data-table--url-state'));
    const rows = tableRows(page);
    await expect(rows.first()).toContainText('Bob 1');

    await page.getByRole('button', { name: '2', exact: true }).click();
    await expect(rows.first()).toContainText('Malcolm 11');
    await expect(page.getByTestId('search')).toContainText('"ppage":"2"');

    // Sorting returns to the first page.
    await page.getByRole('columnheader', { name: 'Name' }).click();
    await expect(page.getByTestId('search')).not.toContainText('ppage');
  });
});

test.describe('Templating', () => {
  test('renders handlebars helpers + markdown to sanitized HTML', async ({ page }) => {
    await page.goto(story('template--helpers'));
    const rendered = page.locator('.md-template').first();
    await expect(rendered).toBeVisible();
    await expect(rendered).not.toBeEmpty();
  });

  test('a table box that scrolls takes keyboard focus, and one that fits does not', async ({
    page,
  }) => {
    const scrolling = page.getByRole('group', { name: 'Table, scrolls sideways' });
    await page.goto(story('rendered-markdown--table-scrolls'));
    await scrolling.focus();
    await expect(scrolling).toBeFocused();

    // (On a phone even the wide column is narrower than the table)
    if ((page.viewportSize()?.width ?? 1280) >= 768) {
      await page.goto(story('rendered-markdown--table-fits'));
      await expect(page.locator('#storybook-root table')).toBeVisible();
      await expect(scrolling).toHaveCount(0);
    }
  });
});

test.describe('Admin attributes', () => {
  // AdminAttributesForm is a controlled input (the camper/registration editors
  // own the value and save it), so check it renders the combined schema with
  // the current value and reports each edit back to its parent.
  test('renders the combined admin schema and reports edits to its parent', async ({ page }) => {
    await page.goto(story('admin-attributes-form--populated'));
    const notes = page.getByLabel('VIP notes');
    await expect(notes).toHaveValue('Major sponsor');

    // The story shows the parent's copy of the value under "Current value".
    const current = page.locator('pre').last();
    await notes.fill('Board member');
    await expect(current).toContainText('"vip_notes": "Board member"');

    await page.getByLabel('Needs review').check();
    await expect(current).toContainText('"needs_review": true');
  });
});

test.describe('Code editor', () => {
  // Monaco is bundled (DR-58): the JSON worker must load from the build for
  // the missing comma to be underlined.
  test('checks JSON in its worker', async ({ page }) => {
    await page.goto(story('json-editor--invalid-json'));
    const editor = page.locator('.monaco-editor').first();
    await expect(editor).toBeVisible();
    await expect(editor.locator('.squiggly-error').first()).toBeVisible();
  });
});

test.describe('Template editor', () => {
  // The story uses a real variable spec and a stand-in preview that flags
  // `frist_name` as a typo and an unclosed {% for %} as a syntax error.
  test('suggests fields from the variable spec and marks problems', async ({ page }) => {
    await page.goto(story('template-editor--with-problems'));
    const editor = page.locator('.monaco-editor').first();
    await expect(editor).toBeVisible();

    // The preview's problems are listed and underlined in the text.
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Unexpected end of template' }),
    ).toBeVisible();
    await expect(editor.locator('.squiggly-warning')).toHaveCount(1);
    await expect(editor.locator('.squiggly-error')).toHaveCount(1);

    // Clicking below the text puts the cursor at the end of the template.
    const box = await editor.boundingBox();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height - 20);
    await page.keyboard.type('{{ camper.attributes.');
    const suggestions = editor.locator('.suggest-widget');
    await expect(suggestions).toContainText('first_name');
    await expect(suggestions).toContainText('linens');
  });

  test('hides the preview and edits in an expanded view', async ({ page }) => {
    await page.goto(story('template-editor--with-problems'));
    const preview = page.getByRole('region', { name: 'Template preview' });
    await expect(preview).toBeVisible();

    // Hidden, the preview's problems are still counted (and underlined).
    await page.getByRole('button', { name: 'Hide preview' }).click();
    await expect(preview).toHaveCount(0);
    await page.getByRole('button', { name: 'Show preview (2 problems)' }).click();
    await expect(preview).toBeVisible();

    // What's typed in the expanded view is there when it closes.
    await page.getByRole('button', { name: 'Expand' }).click();
    const dialog = page.getByRole('dialog', { name: 'Template' });
    const expanded = dialog.locator('.monaco-editor');
    await expect(expanded).toBeVisible();
    await expect(dialog.getByRole('region', { name: 'Template preview' })).toBeVisible();
    const box = await expanded.boundingBox();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height - 20);
    await page.keyboard.type('Total');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.monaco-editor .view-lines')).toContainText('Total');
  });
});

test.describe('Template help', DESKTOP_ONLY, () => {
  test('searches the variables and inserts one', async ({ page }) => {
    await page.goto(story('template-help-panel--with-insert'));
    await page.getByLabel('Search help').fill('nights');
    await expect(page.getByRole('heading', { name: 'attributes:camper' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Insert nights' }).click();
    await expect(page.getByText('Inserted:')).toContainText('.nights');

    await page.getByRole('tab', { name: 'Markdown' }).click();
    await page.getByLabel('Search help').fill('table');
    await expect(page.getByRole('table')).toBeVisible();

    await page.getByRole('tab', { name: 'Guides' }).click();
    await expect(page.getByRole('heading', { name: 'Jinja basics' })).toBeVisible();
  });
});

test.describe('Email template editor', () => {
  // The story answers the preview itself, filling each {{ … }} with the sample's name.
  test('previews the subject and body for the chosen sample', async ({ page }) => {
    await page.goto(story('email-template-editor--jinja'));
    const preview = page.getByRole('region', { name: 'Template preview' });
    await expect(preview).toContainText('Your invitation to Lee');

    await page.getByRole('combobox', { name: 'Preview for' }).click();
    await page.getByRole('option', { name: 'Sam <sam@example.com>' }).click();
    await expect(preview).toContainText('Your invitation to Sam');
  });
});

test.describe('Email history', () => {
  // The story filters its sample messages the way the server does.
  test('filters by status and searches, on any screen size', async ({ page }) => {
    await page.goto(story('email-history-table--history'));
    const rows = tableRows(page);
    await expect(rows).toHaveCount(6);

    const status = page.getByRole('radiogroup', { name: 'Status' });
    await status.getByText('Failed', { exact: true }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('typo@exmaple.com');

    await status.getByText('All', { exact: true }).click();
    await page.getByPlaceholder('Search recipient or subject…').fill('lee@');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Retrying (2 tried)');
  });
});

test.describe('Recipient filter builder', () => {
  // The story prints the filter JSON the builder produces under it.
  test('builds conditions with operators and values by field type', async ({ page }) => {
    await page.goto(story('recipient-filter-builder--empty'));
    const json = page.getByTestId('filter-json');
    await expect(page.getByText('No conditions: every camper is included.')).toBeVisible();

    await page.getByRole('button', { name: 'Add condition' }).click();
    const row = page.getByRole('group', { name: 'Condition 1' });
    await row.getByRole('combobox', { name: 'Field' }).click();
    await page.getByRole('option', { name: 'Balance' }).click();
    await row.getByRole('combobox', { name: 'Operator' }).click();
    await page.getByRole('option', { name: '>', exact: true }).click();
    await row.getByRole('textbox', { name: 'Value' }).fill('25');
    await expect(json).toContainText('"op": "gt"');
    await expect(json).toContainText('"value": 25');

    await page.getByRole('button', { name: 'Add condition' }).click();
    const second = page.getByRole('group', { name: 'Condition 2' });
    await second.getByRole('combobox', { name: 'Field' }).click();
    await page.getByRole('option', { name: 'Meals' }).click();
    await second.getByRole('combobox', { name: 'Operator' }).click();
    await page.getByRole('option', { name: 'is any of' }).click();
    await second.getByRole('combobox', { name: 'Value' }).click();
    await page.getByRole('option', { name: 'Vegan' }).click();
    await expect(json).toContainText('"Vegan"');

    await page.getByRole('radiogroup', { name: 'Match' }).getByText('any').click();
    await expect(json).toContainText('"combinator": "or"');
    await page.getByRole('button', { name: 'Remove condition 1' }).click();
    await expect(json).not.toContainText('registration.balance');
  });
});

test.describe('Send a group email', DESKTOP_ONLY, () => {
  // The story answers the API itself and prints what it posted.
  test('replaces the recipients with a filter, then confirms the send', async ({ page }) => {
    await page.goto(story('send-dialog--send'));
    await expect(page.getByText('Recipients: 6 of 6 selected')).toBeVisible();

    await page.getByRole('button', { name: 'Choose more recipients' }).click();
    await page.getByRole('button', { name: 'Add condition' }).click();
    const row = page.getByRole('group', { name: 'Condition 1' });
    await row.getByRole('combobox', { name: 'Field' }).click();
    await page.getByRole('option', { name: 'Balance' }).click();
    await row.getByRole('combobox', { name: 'Operator' }).click();
    await page.getByRole('option', { name: '>', exact: true }).click();
    await row.getByRole('textbox', { name: 'Value' }).fill('10');
    await page.getByRole('button', { name: 'Replace the list with 2' }).click();
    await expect(page.getByText('Recipients: 2 of 2 selected')).toBeVisible();

    await page.getByRole('button', { name: 'Send to 2 recipients' }).click();
    const confirm = page.getByRole('dialog', { name: 'Send this email?' });
    await expect(confirm).toContainText('goes to 2 recipients');
    await confirm.getByRole('button', { name: 'Send', exact: true }).click();
    const posted = page.getByTestId('posted');
    await expect(posted).toContainText('/send/');
    await expect(posted).toContainText('"camper:3"');
    await expect(posted).toContainText('"camper:11"');
    await expect(posted).not.toContainText('"camper:4"');
  });
});

test.describe('Form lists', () => {
  // The story prints the form data under the form.
  test('boxes each item with its own remove button and a labelled add button', async ({ page }) => {
    await page.goto(story('json-schema-form--lists'));
    const data = page.getByTestId('list-data');
    await expect(page.getByRole('heading', { name: 'Parking Passes' })).toBeVisible();
    await expect(page.locator('fieldset')).toHaveCount(0);
    // Outside registration, the registration-only field shows.
    await expect(page.getByText('Parking Type')).toBeVisible();

    await page.getByRole('button', { name: 'Add A Parking Pass' }).click();
    await expect(page.locator('.rjsf-field-array').first().getByTitle('Remove')).toHaveCount(2);
    await page.locator('.rjsf-field-array').first().getByTitle('Remove').first().click();
    await expect(page.locator('.rjsf-field-array').first().getByTitle('Remove')).toHaveCount(1);
    await expect(data).toContainText('"parking_passes"');
    // Only the list that opts in can be reordered.
    await expect(page.getByTitle('Move down').first()).toBeVisible();
  });

  test('hides registration-only fields during registration', async ({ page }) => {
    await page.goto(story('json-schema-form--lists-during-registration'));
    await expect(page.getByText('Vehicle Type')).toBeVisible();
    await expect(page.getByText('Parking Type')).toBeHidden();
  });
});

test.describe('Read-only for Reporters', () => {
  // The story wraps the send dialog in a Reporter's permissions.
  test('a Reporter can review recipients but not send', async ({ page }) => {
    await page.goto(story('send-dialog--as-reporter'));
    await expect(page.getByText(/Recipients: \d+ of \d+ selected/)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Send to/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Send a test to me' })).toHaveCount(0);
  });
});

test.describe('User administration', DESKTOP_ONLY, () => {
  test('a new user is a regular user, and you can’t change your own group', async ({ page }) => {
    await page.goto(story('user-form--new-user-as-superuser'));
    await expect(page.getByRole('combobox', { name: 'Django access' })).toHaveValue('Regular user');
    await page.getByRole('textbox', { name: 'Username' }).fill('lee');
    await page.getByRole('textbox', { name: 'Email' }).fill('lee@example.com');
    await page.getByRole('button', { name: 'Add user' }).click();
    await expect(page.getByTestId('saved')).toContainText('"django_access": "regular"');

    await page.goto(story('user-form--edit-yourself'));
    await expect(page.getByRole('combobox', { name: 'Camphoric permission group' })).toBeDisabled();
    await expect(page.getByRole('combobox', { name: 'Django access' })).toBeDisabled();
  });

  test('an Admin adds and renames an organization', async ({ page }) => {
    await page.goto(story('organization-chooser--as-admin'));
    await page.getByRole('button', { name: 'New organization' }).click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Folk Week');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Folk Week')).toBeVisible();

    await page.getByRole('button', { name: 'Change Folk Week' }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const name = page.getByRole('dialog').getByRole('textbox', { name: 'Name' });
    await name.fill('Folk Camp');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Folk Camp')).toBeVisible();
  });
});

test.describe('Apps using OAuth', () => {
  test('your connected apps fit the screen, each with its own Disconnect', async ({ page }) => {
    await page.goto(story('connected-apps-list--your-apps'));
    await expect(page.getByText('Roster sync')).toBeVisible();
    const root = page.locator('#storybook-root');
    expect(await root.evaluate(overflows)).toBe(false);
    await page.getByRole('button', { name: 'Disconnect Lark admin tool' }).click();
    await expect(page.getByTestId('last')).toHaveText('Disconnect: Lark admin tool for pat');
  });

  test('an Admin registers an app with its redirect URIs', DESKTOP_ONLY, async ({ page }) => {
    await page.goto(story('app-form--new-app'));
    await page.getByRole('textbox', { name: 'Name' }).fill('Roster sync');
    await page
      .getByRole('textbox', { name: 'Redirect URIs' })
      .fill('https://sync.example.org/cb\n\nhttps://sync.example.org/other');
    await page.getByRole('button', { name: 'Register app' }).click();
    await expect(page.getByTestId('saved')).toHaveText(
      '{"name":"Roster sync","redirect_uris":["https://sync.example.org/cb","https://sync.example.org/other"]}',
    );
  });
});

test.describe('Personal access tokens', () => {
  test('your tokens fit the screen, each with its own Revoke', async ({ page }) => {
    await page.goto(story('api-token-list--your-tokens'));
    await expect(page.getByText('Nightly export')).toBeVisible();
    const root = page.locator('#storybook-root');
    expect(await root.evaluate(overflows)).toBe(false);
    await page.getByRole('button', { name: 'Revoke import (cmph_Zk9pq7Rt)' }).click();
    await expect(page.getByTestId('last')).toHaveText('Revoke: import (cmph_Zk9pq7Rt)');
  });

  test('a new token’s expiry is chosen, within the server’s cap', async ({ page }) => {
    await page.goto(story('new-token-form--capped'));
    const create = page.getByRole('button', { name: 'Create token' });
    await page.getByRole('textbox', { name: 'Name' }).fill('import');
    await expect(create).toBeDisabled();
    await page.getByRole('combobox', { name: 'Expires' }).click();
    await expect(page.getByRole('option', { name: 'In 30 days' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Never' })).toHaveCount(0);
    await page.getByRole('option', { name: 'In 30 days' }).click();
    await page.getByRole('checkbox', { name: 'Read-only' }).check();
    await create.click();
    await expect(page.getByTestId('sent')).toHaveText(
      '{"name":"import","read_only":true,"expires_in_days":30}',
    );
  });

  test('a token just made is shown whole, to copy', async ({ page }) => {
    await page.goto(story('new-token-secret--just-made'));
    await expect(page.getByRole('textbox', { name: 'Roster script' })).toHaveValue(/^cmph_/);
    await expect(page.getByText(/only time you’ll see this token/)).toBeVisible();
    const root = page.locator('#storybook-root');
    expect(await root.evaluate(overflows)).toBe(false);
  });
});

test.describe('Passwords', () => {
  test('choosing a password checks the two match', async ({ page }) => {
    await page.goto(story('password-forms--set-password'));
    await page.getByLabel('New password', { exact: true }).fill('Correct-horse-9');
    await page.getByLabel('New password again').fill('Correct-horse-8');
    await expect(page.getByText('The passwords don’t match.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Set password' })).toBeDisabled();
    await page.getByLabel('New password again').fill('Correct-horse-9');
    await page.getByRole('button', { name: 'Set password' }).click();
    await expect(page.getByTestId('chosen')).toHaveText('15 characters');
  });

  test('forgot password gives the same answer for any address', async ({ page }) => {
    await page.goto(story('login--sign-in'));
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByRole('textbox', { name: 'Email' }).fill('anyone@example.com');
    await page.getByRole('button', { name: 'Email me a link' }).click();
    await expect(page.getByText(/If an account uses that address/)).toBeVisible();
  });

  test('signing in again over the admin keeps the user in the prompt', async ({ page }) => {
    await page.goto(story('sign-in-again--over-the-admin'));
    const dialog = page.getByRole('dialog', { name: 'Sign in again' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Username' })).toHaveValue('pat');
    await expect(dialog.getByLabel('Password', { exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await expect(page.locator('[inert]').getByLabel('Welcome message')).toHaveCount(1);
  });

  test('a dialog left open under the sign-in prompt is out of reach', async ({ page }) => {
    await page.goto(story('sign-in-again--over-an-open-dialog'));
    const prompt = page.getByRole('dialog', { name: 'Sign in again' });
    await expect(prompt).toBeVisible();
    await page.keyboard.press('Escape');
    // Off the prompt, onto its backdrop, and Escape again.
    await page.mouse.click(5, 5);
    await page.keyboard.press('Escape');
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      await expect(page.getByLabel('Camper note')).not.toBeFocused();
    }
    await expect(page.getByText('Edit camper')).toBeVisible();
    await expect(page.getByTestId('closed')).toHaveCount(0);
  });
});

test.describe('Deletes and history', () => {
  test(
    'a delete that something blocks says why, with no Delete',
    DESKTOP_ONLY,
    async ({ page }) => {
      await page.goto(story('confirm-delete--blocked'));
      await expect(
        page.getByText('Campers or registrations still have this charge.'),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Delete' })).toBeDisabled();
    },
  );

  test(
    'a delete says what it takes with it and who it unassigns',
    DESKTOP_ONLY,
    async ({ page }) => {
      await page.goto(story('confirm-delete--unassigns-campers'));
      await expect(page.getByText('2 lodgings: Cabin A, Cabin B')).toBeVisible();
      await expect(
        page.getByText('23 campers will be unassigned from their lodging'),
      ).toBeVisible();
      await expect(page.getByText(/and 3 more$/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Delete' })).toBeEnabled();
    },
  );

  test('deleting a camper offers to keep a cancellation fee', DESKTOP_ONLY, async ({ page }) => {
    await page.goto(story('cancel-camper--offers-a-fee'));
    await expect(page.getByText('1 custom charge: Linens $25.00')).toBeVisible();
    await page.getByRole('checkbox', { name: /Keep a cancellation fee/ }).check();
    await expect(page.getByRole('button', { name: 'Delete' })).toBeDisabled();
    await page.getByRole('textbox', { name: 'Fee' }).fill('50');
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByTestId('confirmed')).toHaveText('Kept $50.00: Cancellation: Sam Alpha');
  });

  test('a registration lists its own charges, not its campers’', DESKTOP_ONLY, async ({ page }) => {
    await page.goto(story('custom-charges--registrations-own'));
    await expect(page.getByText('Cancellation: Sam Alpha')).toBeVisible();
    await expect(page.getByText('Sheets')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add custom charge' })).toBeVisible();
  });

  test('a history shows who changed what', async ({ page }) => {
    await page.goto(story('history-list--registration'));
    await expect(page.getByText('Main address › City')).toBeVisible();
    await expect(page.getByText('Berkeley → Oakland')).toBeVisible();
    await expect(page.getByText('Anonymous User')).toBeVisible();
  });

  test('a user’s history names each change in full, with older ones to load', async ({ page }) => {
    await page.goto(story('user-history-panel--with-more'));
    await expect(page.getByRole('heading', { name: 'Changes by Reggie Registrar' })).toBeVisible();
    await expect(page.getByText(/^Registration #5 \(Lark Camp\): /).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show older changes' })).toBeVisible();
  });
});

test.describe('Pricing overrides', DESKTOP_ONLY, () => {
  test('a Registrar sees what an overridden line works out to, and can change it', async ({
    page,
  }) => {
    await page.goto(story('fee-breakdown--overridden-as-registrar'));
    await expect(page.getByText(/the pricing works out \$920\.00/)).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Change the override of Tuition' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Override Meals' })).toBeVisible();
    await expect(page.getByText(/Not in effect/)).toBeVisible();
  });

  test('a Reporter sees the override but can’t change it', async ({ page }) => {
    await page.goto(story('fee-breakdown--overridden-as-reporter'));
    await expect(page.getByText(/the pricing works out \$920\.00/)).toBeVisible();
    await expect(page.getByRole('button')).toHaveCount(0);
  });
});

test.describe('Lodging marked full or open', () => {
  test('marked full can’t be chosen, whatever its room', async ({ page }) => {
    await page.goto(story('fields--lodging-requested-marked'));
    await page.getByRole('combobox', { name: 'Area' }).click();
    await expect(page.getByRole('option', { name: 'Tent Field (full)' })).toHaveAttribute(
      'data-combobox-disabled',
      'true',
    );
    await page.getByRole('option', { name: 'Cabins' }).click();
    await page.getByRole('combobox', { name: 'Cabin' }).click();
    // Cabin B has no room but is marked open.
    await expect(page.getByRole('option', { name: 'Cabin B', exact: true })).not.toHaveAttribute(
      'data-combobox-disabled',
      'true',
    );
  });
});

test.describe('Lodging timeline', () => {
  test('units are grouped under sections named for where they are', async ({ page }) => {
    await page.goto(story('lodging-timeline--assignment'));
    const headings = page.locator('#storybook-root [role="heading"][aria-level="3"]');
    await expect(headings).toHaveText(['Camp 1 → Cabins', 'Camp 1 → Tents', 'Top level']);
  });

  test('clicking a camper selects them instead of leaving the page', async ({ page }) => {
    await page.goto(story('lodging-timeline--assignment'));
    await page.getByRole('button', { name: 'Buffy Summers' }).click();
    await expect(page.getByTestId('selected-camper')).toHaveText('Selected: Buffy Summers');
    await page.getByRole('button', { name: 'Ani Skywalker' }).click();
    await expect(page.getByTestId('selected-camper')).toHaveText('Selected: Ani Skywalker');
  });

  test('a camper in a unit with no days is unassigned until dragged in', async ({ page }) => {
    await page.goto(story('lodging-timeline--assignment'));
    // Inara Serra is in Off Site with no days, so she's unassigned with no bar.
    const sidebar = page.getByText(/^Unassigned \(\d+\)$/);
    await expect(sidebar).toHaveText('Unassigned (4)');
    const inara = page.getByRole('button', { name: 'Inara Serra' });
    await expect(inara).toHaveCount(1);

    // Drag her onto Off Site's row (where Kaylee Frye's bar is). dnd-kit scrolls the
    // timeline while the pointer is held near or past its edge, which moves the target
    // under the pointer before the drop (#1008): on a phone, Kaylee's bar starts off
    // screen. So centre her bar in the timeline first, away from the edges; start the
    // drag (past its 5px activation distance) and wait for it; then jump straight to
    // the bar in one move, so the pointer never stops near an edge.
    const kayleeBar = page.getByRole('button', { name: 'Kaylee Frye' });
    await kayleeBar.evaluate((el: { scrollIntoView(options: object): void }) => {
      el.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    const from = (await inara.boundingBox())!;
    const to = (await kayleeBar.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2);
    await expect(inara).toHaveCSS('opacity', '0.4'); // dnd-kit has started the drag
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2);
    // Nothing scrolled the bar away from under the pointer.
    expect(await kayleeBar.boundingBox()).toEqual(to);
    await page.mouse.up();

    await expect(sidebar).toHaveText('Unassigned (3)');
    await expect(inara).toHaveCount(1);
    // She's now a bar in Off Site's row: right of its name, in the slot under Kaylee's bar.
    const bar = (await inara.boundingBox())!;
    const kaylee = (await page.getByRole('button', { name: 'Kaylee Frye' }).boundingBox())!;
    const offSite = (await page
      .getByRole('button', { name: 'Off Site', exact: true })
      .boundingBox())!;
    expect(bar.x).toBeGreaterThan(offSite.x + offSite.width);
    expect(bar.y - kaylee.y).toBeCloseTo(30, 0); // a bar's height and the gap below it
  });

  test('the view narrows to any lodging, a top-level unit included', async ({ page }) => {
    await page.goto(story('lodging-timeline--assignment'));
    await page.getByRole('combobox', { name: 'Show lodging' }).fill('Off');
    await page.getByRole('option', { name: 'Off Site' }).click();
    await expect(page.getByRole('button', { name: 'Kaylee Frye' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bob Ross' })).toHaveCount(0);
  });
});

/** Open a lodging tree story with every node expanded (the tree starts collapsed). */
async function openExpandedTree(page: Page, id: string) {
  await page.goto(story(id));
  // Wait for the tree, or there's nothing to count yet.
  await expect(page.getByRole('button', { name: 'Expand Camp 1' })).toBeVisible();
  const expand = page.getByRole('button', { name: /^Expand / });
  while ((await expand.count()) > 0) await expand.first().click();
}

test.describe('Lodging hierarchy', () => {
  test('lists each node’s children by name', async ({ page }) => {
    await openExpandedTree(page, 'lodging-tree--hierarchy');
    const names = page.locator('#storybook-root').getByText(/^(Camp 1|Off Site|Cabin [AB])$/);
    await expect(names).toHaveText(['Camp 1', 'Cabin A', 'Cabin B', 'Off Site']);
  });

  test('a unit lists its campers on one line', async ({ page }) => {
    await openExpandedTree(page, 'lodging-tree--hierarchy');
    await expect(page.getByText('Bob Ross, Jane Ross', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unassign' })).toHaveCount(0);
  });

  test('starts collapsed; nodes with nodes under them, but the root, expand', async ({ page }) => {
    await page.goto(story('lodging-tree--hierarchy'));
    await expect(page.getByRole('button', { name: /^(Collapse|Expand) Lodging$/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Off Site', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cabins', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Expand Camp 1' }).click();
    await expect(page.getByRole('button', { name: 'Cabin A', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Expand Cabins' }).click();
    await expect(page.getByText('Bob Ross, Jane Ross', { exact: true })).toBeVisible();
    // A unit has nothing under it to collapse but its campers.
    await expect(page.getByRole('button', { name: /^(Collapse|Expand) Cabin A$/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Collapse Cabins' }).click();
    await expect(page.getByRole('button', { name: 'Cabin A', exact: true })).toHaveCount(0);
  });

  test('a node’s name shows all its details, with Edit', async ({ page }) => {
    await openExpandedTree(page, 'lodging-tree--hierarchy');
    await page.getByRole('button', { name: 'Cabins', exact: true }).click();
    const panel = page.getByRole('region', { name: 'Details for Cabins' });
    await expect(panel.getByText('3 of 4')).toBeVisible();
    await expect(panel.getByText('4 (the sum of the units under it)')).toBeVisible();
    await expect(panel.getByText('Choose one')).toBeVisible();
    await expect(panel.getByText(/remind campers to bring warm sleeping bags/)).toBeVisible();
    await panel.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByTestId('editing')).toHaveText('Editing: Cabins');
  });

  test('a Reporter sees a node’s details but can’t edit it', async ({ page }) => {
    await openExpandedTree(page, 'lodging-tree--as-reporter');
    await page.getByRole('button', { name: 'Cabin A', exact: true }).click();
    const panel = page.getByRole('region', { name: 'Details for Cabin A' });
    await expect(panel.getByText('2 of 2')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  });
});

test.describe('Lodging notes', () => {
  test('the hierarchy opens a node’s notes from its icon', async ({ page }) => {
    await openExpandedTree(page, 'lodging-tree--hierarchy');
    await expect(page.getByRole('button', { name: 'Notes for Cabin B' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Notes for Cabin A' }).click();
    await expect(page.getByText(/The ladder to the top bunk is broken/)).toBeVisible();
  });

  test('selecting a unit on the timeline shows its details and notes', async ({ page }) => {
    await page.goto(story('lodging-timeline--assignment'));
    // Cabins, Cabin A and Tent 1 have notes.
    await expect(page.getByRole('img', { name: 'Has notes' })).toHaveCount(3);
    await page.getByRole('button', { name: 'Cabin A', exact: true }).click();
    const panel = page.getByRole('region', { name: 'Details for Cabin A' });
    await expect(panel.getByText('2 of 2')).toBeVisible();
    await expect(panel.getByText(/The ladder to the top bunk is broken/)).toBeVisible();
  });

  test('selecting a section on the timeline shows its parent’s notes', async ({ page }) => {
    await page.goto(story('lodging-timeline--assignment'));
    await page.getByRole('button', { name: 'Camp 1 → Cabins' }).click();
    const panel = page.getByRole('region', { name: 'Details for Cabins' });
    await expect(panel.getByText(/remind campers to bring warm sleeping bags/)).toBeVisible();
  });
});

test.describe('Camper lodging tab', () => {
  test('shows where the camper is placed, the unit’s notes, and who else is there', async ({
    page,
  }) => {
    await page.goto(story('camper-lodging--placed'));
    await expect(page.getByText('Camp 1 → Cabins → Cabin A')).toBeVisible();
    await expect(page.getByText('3 days: Fri 10/16 – Sun 10/18')).toBeVisible();
    await expect(page.getByText(/The ladder to the top bunk is broken/)).toBeVisible();
    const others = page.getByRole('list', { name: 'Others in this unit' });
    await expect(others.getByRole('listitem')).toHaveText([
      /^Annie Ross1 day: Fri 10\/16$/,
      /^Jane Ross2 days: Sat 10\/17 – Sun 10\/18$/,
    ]);
    await others.getByRole('button', { name: 'Jane Ross' }).click();
    await expect(page.getByTestId('opened')).toHaveText('Opened: camper 2');
    await page.getByRole('button', { name: 'Open in Lodging' }).click();
    await expect(page.getByTestId('opened')).toHaveText('Opened: lodging');
  });

  test('says when no one else is in the unit', async ({ page }) => {
    await page.goto(story('camper-lodging--alone'));
    await expect(page.getByText('No one else')).toBeVisible();
  });

  test('a camper not yet placed reads as unassigned', async ({ page }) => {
    await page.goto(story('camper-lodging--unassigned'));
    await expect(page.getByText('Unassigned')).toBeVisible();
    await expect(page.getByText('Others in this unit')).toHaveCount(0);
    await expect(page.getByRole('checkbox')).toHaveCount(0);
  });

  test('the days present are ticked off, in day order, but not departure day', async ({ page }) => {
    await page.goto(story('camper-lodging--placed'));
    await expect(page.getByRole('checkbox')).toHaveCount(4);
    await expect(page.getByLabel('Mon 10/19')).toHaveCount(0);
    await expect(page.getByText('Mon 10/19 is departure day; no one stays over.')).toBeVisible();

    await page.getByLabel('Sat 10/17').uncheck();
    await page.getByLabel('Thu 10/15').check();
    await expect(page.getByText('3 days: Thu 10/15, Fri 10/16, Sun 10/18')).toBeVisible();
    await expect(page.getByTestId('stay')).toHaveText('Stay: 2026-10-15, 2026-10-16, 2026-10-18');
  });

  test('a Reporter sees the days but can’t change them', async ({ page }) => {
    await page.goto(story('camper-lodging--for-a-reporter'));
    await expect(page.getByLabel('Fri 10/16')).toBeChecked();
    await expect(page.getByLabel('Fri 10/16')).toBeDisabled();
  });
});

test.describe('Camper lodging info', () => {
  test('shows what an admin needs to place the camper', async ({ page }) => {
    await page.goto(story('camper-lodging-info--placed'));
    const panel = page.getByRole('region', { name: 'Lodging details for Bob Ross' });
    await expect(panel.getByText('Yes, with Jane Ross')).toBeVisible();
    await expect(panel.getByText('Bob needs a lower bunk.')).toBeVisible();
    await expect(panel.getByText('Would like to be near the bathhouse.')).toBeVisible();
    await expect(panel.getByText(/The top bunk is broken/)).toBeVisible();
    await expect(panel.getByText('3 days: Fri 10/16 – Sun 10/18')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Unassign' })).toBeVisible();
  });

  test('a Reporter can read it but not unassign', async ({ page }) => {
    await page.goto(story('camper-lodging-info--placed-as-reporter'));
    await expect(page.getByText('Yes, with Jane Ross')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unassign' })).toHaveCount(0);
  });
});

test.describe('Promo codes', () => {
  test('a registrant applies a code, and can’t continue with one left unapplied', async ({
    page,
  }) => {
    await page.goto(story('promo-code-entry--working'));
    const field = page.getByRole('textbox', { name: 'Promo code' });
    await field.fill('winter');
    await field.press('Enter');
    await expect(page.getByRole('alert')).toHaveText(/isn’t valid for this event/);

    await field.fill('spring');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByText('Applied: Spring sale — $20 off')).toBeVisible();
    await page.getByRole('button', { name: 'Continue to payment' }).click();
    await expect(page.getByText('Submitted.')).toBeVisible();

    await field.fill('springtime');
    await page.getByRole('button', { name: 'Continue to payment' }).click();
    await expect(page.getByRole('alert')).toHaveText(/Apply this promo code, or clear it/);
    await expect(page.getByText('Submitted.')).toHaveCount(0);
  });

  test('the review names a per-camper discount on each camper it applies to', async ({ page }) => {
    await page.goto(story('registration-review--with-promo-code'));
    // The registration's discount and the second camper's; the first's is $0.
    await expect(page.getByText('Sibling discount')).toHaveCount(2);
    await expect(page.getByText('-$100.00')).toHaveCount(2);
  });

  test('an admin edits a code', async ({ page }) => {
    await page.goto(story('promo-code-form--per-camper-expiring'));
    await expect(page.getByRole('radio', { name: 'For each camper' })).toBeChecked();
    await page.getByRole('textbox', { name: 'Label' }).fill('Siblings');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('#storybook-root pre')).toContainText('"label": "Siblings"');
    await expect(page.locator('#storybook-root pre')).toContainText('"scope": "camper"');
    await expect(page.locator('#storybook-root pre')).toContainText(
      '"expiration_date": "2026-12-01T08:00:00.000Z"',
    );
  });

  test('an admin chooses who can’t use a code', async ({ page }) => {
    await page.goto(story('promo-code-form--not-for-some'));
    // The pricing-logic editor loads after the form and pushes the checkboxes
    // down, so a click before it's in lands on whatever was there.
    await expect(page.locator('.monaco-editor .view-lines')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Invited as Staff' })).toBeChecked();
    await page.getByRole('checkbox', { name: 'Registrants without an invitation' }).uncheck();
    await page.getByRole('checkbox', { name: 'Invited as Work-trade' }).check();
    await page.getByRole('button', { name: 'Save' }).click();
    const saved = page.locator('#storybook-root pre');
    await expect(saved).toContainText('"excludes_uninvited": false');
    await expect(saved).toContainText(/"excluded_registration_types": \[\s*11,\s*12\s*\]/);
  });
});

test.describe('Custom charge types', DESKTOP_ONLY, () => {
  test('an admin adds a type, its name following the label', async ({ page }) => {
    await page.goto(story('custom-charge-types-settings--as-admin'));
    await page.getByRole('button', { name: 'Add charge type' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Label' }).fill('Extra bedding');
    await expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('extra_bedding');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(tableRows(page).filter({ hasText: 'Extra bedding' })).toContainText(
      'extra_bedding',
    );
  });

  test('a name another type has is refused, with the reason', async ({ page }) => {
    await page.goto(story('custom-charge-types-settings--as-admin'));
    await page.getByRole('button', { name: 'Edit Scholarship' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Name' }).fill('linens');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(
      dialog.getByText('Another charge type of this event has this name.'),
    ).toBeVisible();
  });

  test('a type campers still have can’t be deleted, and the preview says why', async ({ page }) => {
    await page.goto(story('custom-charge-types-settings--as-admin'));
    await expect(page.getByRole('button', { name: 'Delete Cancellation fee' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Delete Linens' }).click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByText('Campers or registrations still have this charge.'),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Delete' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('button', { name: 'Delete Scholarship' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(tableRows(page).filter({ hasText: 'Scholarship' })).toHaveCount(0);
  });

  test('the cancellation-fee type keeps its name', async ({ page }) => {
    await page.goto(story('custom-charge-type-form--cancellation-fee'));
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveAttribute('readonly');
    await page.getByRole('textbox', { name: 'Label' }).fill('Late cancellation');
    await page.getByRole('button', { name: 'Save' }).click();
    const saved = page.locator('#storybook-root pre');
    await expect(saved).toContainText('"label": "Late cancellation"');
    await expect(saved).toContainText('"name": "cancellation_fee"');
  });
});

test.describe('Payments and invoices', () => {
  test('a registrant chooses a payment option and sees what it costs each way', async ({
    page,
  }) => {
    await page.goto(story('payment-options--deposit-choice'));
    await page.getByRole('radio', { name: '50% Deposit: $550.00' }).check();
    await expect(page.getByText('$563.75')).toBeVisible();
    await expect(page.getByText(/includes \$13\.75 handling/)).toBeVisible();
  });

  test('an invoice lists each refund under the payment it gives back from', async ({ page }) => {
    await page.goto(story('invoice-card--pay-pal-with-refund'));
    await expect(page.getByText('↳ Refund (PayPal)')).toBeVisible();
    await expect(page.getByText('Electronic payment handling')).toBeVisible();
  });

  test('a Reporter sees an invoice’s notes and can only copy its link', async ({ page }) => {
    await page.goto(story('invoice-card--as-a-reporter'));
    await expect(page.getByText('Invoice #2: Full Payment')).toBeVisible();
    // Only sharing its pay link; nothing that changes it.
    await expect(page.getByRole('button', { name: 'Copy pay link' })).toBeVisible();
    await expect(page.locator('#storybook-root button')).toHaveCount(1);
  });

  test('editing an invoice fills in the balance and the handling fee', async ({ page }) => {
    await page.goto(story('edit-invoice-modal--with-uninvoiced-balance'));
    await page.getByRole('button', { name: 'Use the balance' }).click();
    await page.getByRole('button', { name: 'Calculate' }).click();
    await expect(page.getByRole('textbox', { name: 'Amount' })).toHaveValue('$1000');
    await expect(page.getByRole('textbox', { name: 'Electronic payment handling' })).toHaveValue(
      '$25',
    );
  });

  test('an invoice’s pay page shows what’s due and who it’s for', async ({ page }) => {
    await page.goto(story('invoice-summary--due'));
    await expect(page.getByText('Bob R., Jane R.', { exact: false })).toBeVisible();
    await expect(page.getByText('$1,425.00').first()).toBeVisible();
  });

  test('a registrar makes an invoice for the balance', async ({ page }) => {
    await page.goto(story('new-invoice-modal--for-the-balance'));
    await expect(page.getByRole('textbox', { name: 'Description' })).toHaveValue(
      'Registration balance',
    );
    await expect(page.getByRole('textbox', { name: 'Amount' })).toHaveValue('$1425');
  });
});

test.describe('Light or dark mode', () => {
  test('follows the system, remembers a choice, and can go back', async ({ page }) => {
    const scheme = page.locator('html');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(story('color-scheme-toggle--corner'));
    await expect(scheme).toHaveAttribute('data-mantine-color-scheme', 'light');

    // System follows the OS as it changes.
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(scheme).toHaveAttribute('data-mantine-color-scheme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(scheme).toHaveAttribute('data-mantine-color-scheme', 'light');

    // A choice overrides the OS and is remembered.
    await page.getByRole('button', { name: 'Light or dark mode: System' }).click();
    await page.getByRole('menuitem', { name: 'Dark' }).click();
    await expect(scheme).toHaveAttribute('data-mantine-color-scheme', 'dark');
    await page.reload();
    await expect(scheme).toHaveAttribute('data-mantine-color-scheme', 'dark');

    // System goes back to the OS.
    await page.getByRole('button', { name: 'Light or dark mode: Dark' }).click();
    await page.getByRole('menuitem', { name: 'System' }).click();
    await expect(scheme).toHaveAttribute('data-mantine-color-scheme', 'light');
  });
});

test.describe('Admin header on a narrow screen', () => {
  test('the user menu shows initials on a phone and the name elsewhere', async ({ page }) => {
    await page.goto(story('user-menu--admin'));
    // Either way the button is named for who's signed in.
    const menu = page.getByRole('button', { name: /Pat Alpha/ });
    await expect(menu).toBeVisible();
    const initials = menu.getByText('PA', { exact: true });
    if ((page.viewportSize()?.width ?? 1280) < 768) {
      await expect(initials).toBeVisible();
    } else {
      await expect(initials).toBeHidden();
    }
    await menu.click();
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
  });
});

test.describe('Form actions', () => {
  test('Save stays in view as a long form scrolls, and covers no field at the end', async ({
    page,
  }) => {
    await page.goto(story('form-actions--long-page'));
    const save = page.getByRole('button', { name: 'Save' });
    const lastField = page.getByLabel('Field 16');

    // The form runs past the bottom of the screen, and Save is there anyway.
    await expect(lastField).not.toBeInViewport();
    await expect(save).toBeInViewport({ ratio: 0.99 });

    await page.getByLabel('Field 3').fill('changed');
    await expect(page.getByText('Unsaved changes')).toBeInViewport();

    // Scrolled to the last field, at the end of the page, it sits above the bar.
    await lastField.scrollIntoViewIfNeeded();
    const bar = await page.locator('.camphoric-form-actions').boundingBox();
    const field = await lastField.boundingBox();
    expect(field!.y + field!.height).toBeLessThanOrEqual(bar!.y);

    await save.click();
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
  });

  test('a dialog’s Save is in view while its fields run past the bottom', async ({ page }) => {
    await page.goto(story('form-actions--in-a-dialog'));
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Field 16')).not.toBeInViewport();
    await expect(dialog.getByRole('button', { name: 'Save' })).toBeInViewport({ ratio: 0.99 });
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 0.99 });
  });

  test('a Reporter has Close, and no Save', async ({ page }) => {
    await page.goto(story('form-actions--for-a-reporter'));
    await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
  });
});

test.describe('Concurrent editing', DESKTOP_ONLY, () => {
  test('a refused save shows what both sides changed, and asks', async ({ page }) => {
    await page.goto(story('edit-conflict--same-field'));
    const row = page.getByRole('row', { name: /First name/ });
    await expect(row.getByText('Pattie')).toBeVisible();
    await expect(row.getByText('Patricia')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save mine on top of theirs' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Discard mine' })).toBeVisible();
  });

  test('without overlap, saving mine keeps theirs too', async ({ page }) => {
    await page.goto(story('edit-conflict--different-fields'));
    await expect(page.getByText('You both changed')).toHaveCount(0);
    await expect(page.getByText('Saving yours keeps their changes too.')).toBeVisible();
  });
});

test.describe('Edit leases', DESKTOP_ONLY, () => {
  test('a record someone else is editing says who, and offers to edit anyway', async ({ page }) => {
    await page.goto(story('edit-lease-notice--someone-else-is-editing'));
    await expect(page.getByText('Alex Registrar is editing this registration')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit anyway' })).toBeVisible();
  });

  test('unsaved changes here are warned about when someone else has it', async ({ page }) => {
    await page.goto(story('edit-lease-notice--they-took-it-over'));
    await expect(page.getByText(/Your changes here aren’t saved yet/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Take it back' })).toBeVisible();
  });
});

test.describe('Being edited', DESKTOP_ONLY, () => {
  test('a list row says who is editing it', async ({ page }) => {
    await page.goto(story('being-edited--in-a-list'));
    await expect(page.getByRole('img', { name: /^Alex Registrar is editing this/ })).toBeVisible();
  });
});

test.describe('Record deleted', () => {
  test('an editor says when someone else deleted its record', async ({ page }) => {
    await page.goto(story('record-deleted--over-an-editor'));
    await expect(page.getByText('Someone else deleted this report')).toBeVisible();
  });
});

test.describe('Report list', DESKTOP_ONLY, () => {
  test('categories collapse and expand, by mouse and keyboard', async ({ page }) => {
    await page.goto(story('report-list--some-collapsed'));
    const rooming = page.getByRole('button', { name: /^Rooming,/ });
    const finance = page.getByRole('button', { name: /^Finance,/ });
    await expect(rooming).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: /^Cabin assignments/ })).toBeHidden();
    await expect(finance).toHaveAttribute('aria-expanded', 'true');

    await rooming.click();
    const cabins = page.getByRole('button', { name: /^Cabin assignments/ });
    await expect(cabins).toBeVisible();

    await finance.focus();
    await page.keyboard.press('Enter');
    await expect(finance).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: /^Payments/ })).toBeHidden();
  });
});

test.describe('Live updates', DESKTOP_ONLY, () => {
  test('the header says when live updates are off', async ({ page }) => {
    await page.goto(story('live-updates-status--off'));
    await expect(page.getByText('Live updates off')).toBeVisible();
  });
});
