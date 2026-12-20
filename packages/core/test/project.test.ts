import { describe, expect, it } from 'vitest';
import { EXPORT_PRESETS, LyricProjectSchema, ProjectValidationError, createProject, estimateExportBytes, exportFileName, hasBlockingIssues, loadProject, parsePlainLyrics, distributeWords, runPreflight, safeFileName, templateConfig, uniqueName, TEMPLATE_INFO, TemplateConfigSchema, type TemplateId } from '../src';

const fixedNow = new Date('2026-12-20T10:00:00Z');

describe('project serialisation and migration', () => {
  it('creates a valid project and round-trips JSON', () => {
    const p = createProject({ title: 'Ten Days To Live', now: fixedNow });
    expect(p.slug).toBe('ten-days-to-live');
    expect(LyricProjectSchema.parse(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
  it('migrates schema 0 files', () => {
    const p = createProject({ title: 'Old', now: fixedNow }) as Record<string, unknown>;
    const { schemaVersion: _v, timing: _t, flags: _f, ...legacy } = p;
    const { project, migratedFrom } = loadProject(legacy);
    expect(migratedFrom).toBe(0);
    expect(project.schemaVersion).toBe(1);
    expect(project.timing.leadInMs).toBe(150);
  });
  it('rejects newer schema versions and invalid data with a clear error', () => {
    const p = createProject({ title: 'X', now: fixedNow });
    expect(() => loadProject({ ...p, schemaVersion: 99 })).toThrow(/neueren Version/);
    try {
      loadProject({ ...p, durationMs: -5 });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ProjectValidationError);
      expect((e as ProjectValidationError).issues[0]!.path).toBe('durationMs');
    }
  });
});

describe('templates and export config', () => {
  it('every template default validates', () => {
    for (const id of Object.keys(TEMPLATE_INFO) as TemplateId[]) {
      expect(() => TemplateConfigSchema.parse(templateConfig(id))).not.toThrow();
    }
    const cs = templateConfig('cinematic-soul');
    expect(cs.text).toMatchObject({ fontFamily: 'Cormorant Garamond', fontWeight: 500, fontSize: 76, color: '#F5F0E8', letterSpacingEm: 0.02, lineHeight: 1.25, fadeInMs: 350, fadeOutMs: 300 });
    expect(cs.background).toMatchObject({ zoomStart: 1, zoomEnd: 1.08 });
    expect(cs.layout.maxLines).toBe(2);
  });
  it('names export files', () => {
    const p = { artist: 'Bee Tween', title: 'Ten Days To Live' };
    expect(exportFileName(p, EXPORT_PRESETS[0]!)).toBe('Bee Tween - Ten Days To Live (Official Lyric Video).mp4');
    expect(exportFileName(p, EXPORT_PRESETS[1]!)).toBe('Bee Tween - Ten Days To Live (Official Lyric Video) [4K].mp4');
    expect(exportFileName(p, EXPORT_PRESETS[2]!)).toContain('[Vertical]');
    expect(safeFileName('a/b:c?')).toBe('abc');
    expect(uniqueName('x.mp4', (n) => n === 'x.mp4' || n === 'x (2).mp4')).toBe('x (3).mp4');
  });
  it('estimates export size', () => {
    const bytes = estimateExportBytes(EXPORT_PRESETS[0]!, 180_000);
    expect(bytes).toBeGreaterThan(250e6);
    expect(bytes).toBeLessThan(320e6);
  });
});

describe('preflight', () => {
  function project() {
    const p = createProject({ title: 'Placeholder', now: fixedNow });
    p.durationMs = 30_000;
    p.audio = { path: 'assets/audio/song.wav', originalName: 'song.wav', sha256: 'x', format: 'wav', durationMs: 30_000, sampleRate: 48_000, channels: 2, tags: {} };
    const { lines } = parsePlainLyrics('one two three\nfour five six');
    p.lyrics = [distributeWords({ ...lines[0]!, startMs: 1000, endMs: 3000 }), lines[1]!];
    return p;
  }
  const env = { existingFiles: new Set(['assets/audio/song.wav']), availableFonts: new Set(['Cormorant Garamond']) };

  it('reports untimed lines as errors and passes otherwise', () => {
    const issues = runPreflight(project(), env, [EXPORT_PRESETS[0]!]);
    expect(issues.find((i) => i.code === 'untimed-line')?.level).toBe('error');
    expect(hasBlockingIssues(issues)).toBe(true);
    const ok = project();
    ok.lyrics = [ok.lyrics[0]!];
    expect(hasBlockingIssues(runPreflight(ok, env, [EXPORT_PRESETS[0]!]))).toBe(false);
  });
  it('detects missing media, fonts, disk space and odd dimensions', () => {
    const p = project();
    p.template.text.fontFamily = 'Nope Sans';
    const issues = runPreflight(p, { existingFiles: new Set(), availableFonts: new Set(), freeBytes: 1000 }, [{ ...EXPORT_PRESETS[0]!, width: 1921 }]);
    const codes = issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['missing-file', 'missing-font', 'disk-space', 'invalid-export']));
  });
  it('warns about overlaps and reading speed', () => {
    const p = project();
    const { lines } = parsePlainLyrics('this is a very long line that nobody can read in such a short time\nshort');
    p.lyrics = [distributeWords({ ...lines[0]!, startMs: 1000, endMs: 1500 }), distributeWords({ ...lines[1]!, startMs: 1200, endMs: 2500 })];
    const codes = runPreflight(p, env, [EXPORT_PRESETS[0]!]).map((i) => i.code);
    expect(codes).toContain('overlap');
    expect(codes).toContain('reading-speed');
  });
});
