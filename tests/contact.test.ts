import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { render } from '@react-email/components';
import { ContactEmailTemplate } from '../components/contact-email-template';
import { CONTACT_SEND_ERROR } from '../domain/contact/contact-messages';

// The action builds its Resend client at import time, so the mocks must be in
// place before actions.ts is imported.
const send = mock();
mock.module('resend', () => ({
  Resend: class {
    emails = { send };
  },
}));
const capture = mock();
mock.module('@/lib/posthog-server', () => ({
  getPostHogClient: () => ({ capture, identify: mock() }),
}));

const { sendContactEmail } = await import('../app/kontakt/actions');

const sample = {
  firstName: 'Zorislava',
  lastName: 'Petrović',
  email: 'zorislava@example.com',
  phoneNumber: '+381601234567',
  message: 'Zanima me reformer termin u utorak ujutru.',
  contactMethod: 'email' as const,
};

function validFormData() {
  const formData = new FormData();
  for (const [key, value] of Object.entries(sample)) {
    formData.set(key, value);
  }
  return formData;
}

describe('contact email template', () => {
  test('renders the submission with the dark-mode styles in the head', async () => {
    const html = await render(ContactEmailTemplate(sample));

    expect(html).toContain('Nova poruka sa kontakt forme');
    expect(html).toContain(sample.firstName);
    expect(html).toContain(sample.message);
    expect(html).toContain('prefers-color-scheme: dark');
    const head = html.slice(html.indexOf('<head'), html.indexOf('</head>'));
    expect(head).toContain('prefers-color-scheme: dark');
  });
});

describe('sendContactEmail', () => {
  beforeEach(() => {
    send.mockReset();
    capture.mockReset();
  });

  test('hides a thrown library error behind the friendly message', async () => {
    const libraryText = 'You are trying to use the following Tailwind classes';
    send.mockImplementation(() => {
      throw new Error(libraryText);
    });

    const state = await sendContactEmail(null, validFormData());

    expect(state).toEqual({ success: false, error: CONTACT_SEND_ERROR });
    expect(state.error).not.toContain(libraryText);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'contact_form_error',
        properties: expect.objectContaining({ error_message: libraryText }),
      }),
    );
  });

  test('shows the friendly message when Resend returns an error', async () => {
    send.mockResolvedValue({
      data: null,
      error: { name: 'validation_error', message: 'Invalid from address' },
    });

    const state = await sendContactEmail(null, validFormData());

    expect(state).toEqual({ success: false, error: CONTACT_SEND_ERROR });
  });

  test('returns field errors without sending when validation fails', async () => {
    const formData = validFormData();
    formData.set('firstName', '');

    const state = await sendContactEmail(null, formData);

    expect(state.success).toBe(false);
    expect(state.errors?.firstName).toBeString();
    expect(send).not.toHaveBeenCalled();
  });
});
