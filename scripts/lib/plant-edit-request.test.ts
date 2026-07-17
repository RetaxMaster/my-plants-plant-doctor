import { describe, expect, it } from 'vitest';
import { buildProfilePatch, buildProgressForm, PROFILE_FIELDS } from './plant-edit-request.js';

describe('buildProfilePatch', () => {
  it('targets PATCH /plants/:pinned/profile and forwards only known profile fields', () => {
    const r = buildProfilePatch('plant-3', { potType: 'terracotta', hasDrainage: true, bogus: 'x' } as never);
    expect(r.path).toBe('/plants/plant-3/profile');
    expect(r.body).toEqual({ potType: 'terracotta', hasDrainage: true });
    expect(r.body).not.toHaveProperty('bogus');
  });

  it('passes an explicit null through (null CLEARS a profile field)', () => {
    const r = buildProfilePatch('plant-3', { potSizeCm: null });
    expect(r.body).toEqual({ potSizeCm: null });
  });

  it('rejects an empty patch (nothing to change)', () => {
    expect(() => buildProfilePatch('plant-3', {})).toThrow(/no.*field/i);
  });

  it('exposes the 9 editable profile fields', () => {
    expect(PROFILE_FIELDS).toContain('potType');
    expect(PROFILE_FIELDS).toContain('nearHeater');
    expect(PROFILE_FIELDS).toHaveLength(9);
  });
});

describe('buildProgressForm', () => {
  it('targets the pinned plant + entry and encodes fields as multipart form values', () => {
    const r = buildProgressForm('plant-3', 'entry-7', { health: 'POOR', observations: 'browning', sizeCm: 30, tags: ['YELLOWING_LEAVES'] });
    expect(r.path).toBe('/plants/plant-3/progress/entry-7');
    expect(r.form.get('health')).toBe('POOR');
    expect(r.form.get('observations')).toBe('browning');
    expect(r.form.get('sizeCm')).toBe('30');           // numbers become strings (multipart)
    expect(r.form.get('tags')).toBe('["YELLOWING_LEAVES"]'); // tags = one JSON-encoded array
  });

  it('sends an empty string to CLEAR a clearable field', () => {
    const r = buildProgressForm('plant-3', 'entry-7', { observations: '' });
    expect(r.form.get('observations')).toBe('');
  });

  it('rejects an empty progress edit', () => {
    expect(() => buildProgressForm('plant-3', 'entry-7', {})).toThrow(/no.*field/i);
  });
});
