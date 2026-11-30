import { describe, it, expect } from 'vitest';
import { sanitizeErrorMessage } from './taskSaveErrors';

describe('sanitizeErrorMessage', () => {
  it('remove tokens JWT e e-mails', () => {
    const s = sanitizeErrorMessage('fail eyJhbGciOi.eyJzdWIiOi.abc123 user a@b.com');
    expect(s).not.toContain('eyJ');
    expect(s).not.toContain('a@b.com');
  });
  it('limita a 1000 caracteres', () => {
    expect(sanitizeErrorMessage('x'.repeat(5000)).length).toBe(1000);
  });
});
