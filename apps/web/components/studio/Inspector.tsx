'use client';
import type { BackgroundEffects, LayoutConfig, LyricLine, TemplateConfig, TextStyle, TitleCard } from '@bee/core';
import { formatClock, isTimed, lineBoundsFromWords, parseTimestamp, setLineTimes, TEMPLATE_INFO } from '@bee/core';
import { BUNDLED_FONT_LIST } from '@bee/compositions/fonts-list';
import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { NativeSelect, Textarea } from '@/components/ui/input';
import { Field, Section, Switch, Tooltip } from '@/components/ui/misc';
import { ColorField, NumberField } from '@/components/ui/number-field';
import { api, cn } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { usePlayback } from '@/stores/playback';

type Tab = 'design' | 'background' | 'layout' | 'titles' | 'selection';

/** Mutates the template inside one history step (sliders are grouped by pointer gestures). */
function useTemplate() {
  const tpl = useEditor((s) => s.project!.template);
  const mutate = useEditor((s) => s.mutate);
  const setText = <K extends keyof TextStyle>(k: K, v: TextStyle[K]) => mutate((p) => void (p.template.text[k] = v));
  const setFx = <K extends keyof BackgroundEffects>(k: K, v: BackgroundEffects[K]) => mutate((p) => void (p.template.background[k] = v));
  const setLayout = <K extends keyof LayoutConfig>(k: K, v: LayoutConfig[K]) => mutate((p) => void (p.template.layout[k] = v));
  const setTpl = (fn: (t: TemplateConfig) => void) => mutate((p) => fn(p.template));
  return { tpl, setText, setFx, setLayout, setTpl };
}

function useFontFamilies(slug: string) {
  const [custom, setCustom] = useState<string[]>([]);
  useEffect(() => {
    api<{ fonts: { family: string }[] }>(`/api/projects/${slug}/fonts`)
      .then((r) => setCustom([...new Set(r.fonts.map((f) => f.family))]))
      .catch(() => undefined);
  }, [slug]);
  return custom;
}

function TypographySection() {
  const { tpl, setText } = useTemplate();
  const slug = useEditor((s) => s.project!.slug);
  const custom = useFontFamilies(slug);
  const t = tpl.text;
  const bundled = BUNDLED_FONT_LIST.find((f) => f.family === t.fontFamily);
  const weights = bundled?.weights ?? [100, 200, 300, 400, 500, 600, 700, 800, 900];
  return (
    <Section title="Typografie">
      <Field label="Schrift">
        <NativeSelect value={t.fontFamily} onChange={(e) => setText('fontFamily', e.target.value)}>
          <optgroup label="Mitgeliefert (OFL)">
            {BUNDLED_FONT_LIST.map((f) => (
              <option key={f.id} value={f.family}>
                {f.family}
              </option>
            ))}
          </optgroup>
          {custom.length > 0 && (
            <optgroup label="Projekt">
              {custom.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </optgroup>
          )}
          {!bundled && !custom.includes(t.fontFamily) && <option value={t.fontFamily}>{t.fontFamily} (fehlt)</option>}
        </NativeSelect>
      </Field>
      <Field label="Schnitt">
        <div className="flex gap-1.5">
          <NativeSelect value={String(t.fontWeight)} onChange={(e) => setText('fontWeight', Number(e.target.value))}>
            {weights.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={t.fontStyle} onChange={(e) => setText('fontStyle', e.target.value as TextStyle['fontStyle'])} className="w-[90px]">
            <option value="normal">Normal</option>
            <option value="italic">Kursiv</option>
          </NativeSelect>
        </div>
      </Field>
      <Field label="Größe" hint="px bei 1080 px kurzer Kante">
        <NumberField value={t.fontSize} min={16} max={200} unit="px" onChange={(v) => setText('fontSize', v)} />
      </Field>
      <Field label="Mindestgröße" hint="Kleinste Größe, bevor weiter umbrochen wird">
        <NumberField value={t.minFontSize} min={12} max={t.fontSize} unit="px" onChange={(v) => setText('minFontSize', v)} />
      </Field>
      <Field label="Zeilenhöhe">
        <NumberField value={t.lineHeight} min={0.8} max={2.4} step={0.01} onChange={(v) => setText('lineHeight', v)} />
      </Field>
      <Field label="Laufweite">
        <NumberField value={t.letterSpacingEm} min={-0.1} max={0.4} step={0.005} unit="em" onChange={(v) => setText('letterSpacingEm', v)} />
      </Field>
      <Field label="Ausrichtung">
        <div className="flex gap-1">
          {(['left', 'center', 'right'] as const).map((a) => (
            <Button key={a} size="sm" className="flex-1" variant={t.align === a ? 'active' : 'ghost'} onClick={() => setText('align', a)}>
              {a === 'left' ? 'Links' : a === 'center' ? 'Mitte' : 'Rechts'}
            </Button>
          ))}
        </div>
      </Field>
      <Field label="Schreibweise">
        <NativeSelect value={t.textTransform} onChange={(e) => setText('textTransform', e.target.value as TextStyle['textTransform'])}>
          <option value="none">Wie eingegeben</option>
          <option value="uppercase">Großbuchstaben</option>
          <option value="lowercase">Kleinbuchstaben</option>
        </NativeSelect>
      </Field>
      <Field label="Farbe">
        <ColorField value={t.color} onChange={(v) => setText('color', v)} />
      </Field>
      <Field label="Deckkraft">
        <NumberField value={t.opacity} min={0} max={1} step={0.01} onChange={(v) => setText('opacity', v)} />
      </Field>
      {tpl.templateId === 'word-highlight' && (
        <Field label="Aktives Wort">
          <ColorField value={t.highlightColor} onChange={(v) => setText('highlightColor', v)} />
        </Field>
      )}
    </Section>
  );
}

function EffectsSection() {
  const { tpl, setText } = useTemplate();
  const t = tpl.text;
  return (
    <>
      <Section title="Schatten" actions={<Switch checked={t.shadow.enabled} onCheckedChange={(v) => setText('shadow', { ...t.shadow, enabled: v })} />}>
        {t.shadow.enabled && (
          <>
            <Field label="Farbe">
              <ColorField value={t.shadow.color} onChange={(v) => setText('shadow', { ...t.shadow, color: v })} />
            </Field>
            <Field label="Deckkraft">
              <NumberField value={t.shadow.opacity} min={0} max={1} step={0.01} onChange={(v) => setText('shadow', { ...t.shadow, opacity: v })} />
            </Field>
            <Field label="Weichheit">
              <NumberField value={t.shadow.blur} min={0} max={120} unit="px" onChange={(v) => setText('shadow', { ...t.shadow, blur: v })} />
            </Field>
            <Field label="Versatz Y">
              <NumberField value={t.shadow.offsetY} min={-40} max={40} unit="px" onChange={(v) => setText('shadow', { ...t.shadow, offsetY: v })} />
            </Field>
          </>
        )}
      </Section>
      <Section title="Kontur" actions={<Switch checked={t.stroke.enabled} onCheckedChange={(v) => setText('stroke', { ...t.stroke, enabled: v })} />}>
        {t.stroke.enabled && (
          <>
            <Field label="Farbe">
              <ColorField value={t.stroke.color} onChange={(v) => setText('stroke', { ...t.stroke, color: v })} />
            </Field>
            <Field label="Stärke">
              <NumberField value={t.stroke.width} min={0} max={10} step={0.5} unit="px" onChange={(v) => setText('stroke', { ...t.stroke, width: v })} />
            </Field>
          </>
        )}
      </Section>
      <Section title="Texthintergrund" actions={<Switch checked={t.backdrop.enabled} onCheckedChange={(v) => setText('backdrop', { ...t.backdrop, enabled: v })} />}>
        {t.backdrop.enabled && (
          <>
            <Field label="Farbe">
              <ColorField value={t.backdrop.color} onChange={(v) => setText('backdrop', { ...t.backdrop, color: v })} />
            </Field>
            <Field label="Deckkraft">
              <NumberField value={t.backdrop.opacity} min={0} max={1} step={0.01} onChange={(v) => setText('backdrop', { ...t.backdrop, opacity: v })} />
            </Field>
            <Field label="Innenabstand">
              <NumberField value={t.backdrop.paddingEm} min={0} max={2} step={0.05} unit="em" onChange={(v) => setText('backdrop', { ...t.backdrop, paddingEm: v })} />
            </Field>
            <Field label="Rundung">
              <NumberField value={t.backdrop.radius} min={0} max={60} unit="px" onChange={(v) => setText('backdrop', { ...t.backdrop, radius: v })} />
            </Field>
          </>
        )}
      </Section>
    </>
  );
}

function AnimationSection() {
  const { tpl, setText } = useTemplate();
  const t = tpl.text;
  return (
    <Section title="Animation">
      <Field label="Art">
        <NativeSelect value={t.animation} onChange={(e) => setText('animation', e.target.value as TextStyle['animation'])}>
          <option value="fade">Einblenden</option>
          <option value="fade-up">Einblenden + leicht nach oben</option>
          <option value="fade-blur">Einblenden aus Unschärfe</option>
          <option value="slide">Seitlich gleiten</option>
          <option value="none">Ohne</option>
        </NativeSelect>
      </Field>
      {(t.animation === 'fade-up' || t.animation === 'slide') && (
        <Field label="Weg">
          <NumberField value={t.animationDistance} min={0} max={120} unit="px" onChange={(v) => setText('animationDistance', v)} />
        </Field>
      )}
      <Field label="Einblenden">
        <NumberField value={t.fadeInMs} min={0} max={2000} step={10} unit="ms" onChange={(v) => setText('fadeInMs', v)} />
      </Field>
      <Field label="Ausblenden">
        <NumberField value={t.fadeOutMs} min={0} max={2000} step={10} unit="ms" onChange={(v) => setText('fadeOutMs', v)} />
      </Field>
    </Section>
  );
}

function TemplateOptionsSection() {
  const { tpl, setTpl } = useTemplate();
  const o = tpl.options;
  const setOpt = (k: string, v: unknown) => setTpl((t) => void (t.options[k] = v));
  const num = (k: string, d: number) => (typeof o[k] === 'number' ? (o[k] as number) : d);
  const bool = (k: string, d: boolean) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : d);
  const str = (k: string, d: string) => (typeof o[k] === 'string' ? (o[k] as string) : d);
  if (tpl.templateId === 'modern-neo-soul')
    return (
      <Section title={TEMPLATE_INFO[tpl.templateId].name}>
        <Field label="Akzentlinie">
          <Switch checked={bool('accentBar', true)} onCheckedChange={(v) => setOpt('accentBar', v)} />
        </Field>
        <Field label="Akzentfarbe">
          <ColorField value={str('accentColor', '#D9A35B')} onChange={(v) => setOpt('accentColor', v)} />
        </Field>
      </Section>
    );
  if (tpl.templateId === 'word-highlight')
    return (
      <Section title={TEMPLATE_INFO[tpl.templateId].name}>
        <Field label="Inaktive Wörter">
          <NumberField value={num('inactiveOpacity', 0.5)} min={0.1} max={1} step={0.01} onChange={(v) => setOpt('inactiveOpacity', v)} />
        </Field>
        <Field label="Übergang">
          <NumberField value={num('transitionMs', 120)} min={0} max={600} step={10} unit="ms" onChange={(v) => setOpt('transitionMs', v)} />
        </Field>
      </Section>
    );
  if (tpl.templateId === 'still-cover')
    return (
      <Section title={TEMPLATE_INFO[tpl.templateId].name}>
        <Field label="Titel zeigen">
          <Switch checked={bool('showTitle', true)} onCheckedChange={(v) => setOpt('showTitle', v)} />
        </Field>
        <Field label="Visualizer">
          <Switch checked={bool('visualizer', true)} onCheckedChange={(v) => setOpt('visualizer', v)} />
        </Field>
        <Field label="Covergröße">
          <NumberField value={num('coverSize', 0.5)} min={0.3} max={0.8} step={0.01} onChange={(v) => setOpt('coverSize', v)} />
        </Field>
      </Section>
    );
  if (tpl.templateId === 'stream-lounge')
    return (
      <Section title={TEMPLATE_INFO[tpl.templateId].name}>
        <Field label="Titel zeigen">
          <Switch checked={bool('showTitle', true)} onCheckedChange={(v) => setOpt('showTitle', v)} />
        </Field>
        <Field label="Titelgröße">
          <NumberField value={num('titleSize', 42)} min={20} max={90} step={1} unit="px" onChange={(v) => setOpt('titleSize', v)} />
        </Field>
        <Field label="Frequenzband">
          <Switch checked={bool('visualizer', true)} onCheckedChange={(v) => setOpt('visualizer', v)} />
        </Field>
        <Field label="Abdunklung" hint="Weicher Schatten hinter dem Textblock, damit die Lyrics auf hellen Bildern lesbar bleiben">
          <NumberField value={num('shade', 0.6)} min={0} max={1} step={0.01} onChange={(v) => setOpt('shade', v)} />
        </Field>
        <Field label="Schnee">
          <Switch checked={bool('snow', true)} onCheckedChange={(v) => setOpt('snow', v)} />
        </Field>
        {bool('snow', true) && (
          <Field label="Schneemenge">
            <NumberField value={num('snowAmount', 0.5)} min={0.1} max={1} step={0.01} onChange={(v) => setOpt('snowAmount', v)} />
          </Field>
        )}
      </Section>
    );
  return null;
}

function BackgroundSection() {
  const { tpl, setFx } = useTemplate();
  const bpm = useEditor((s) => s.project!.analysis?.bpm);
  const fx = tpl.background;
  return (
    <>
      <Section title="Bewegung">
        <Field label="An Musik koppeln" hint="Bewegung folgt dem Tempo, Refrains bekommen etwas mehr Weite, Überblendungen dauern ganze Beats">
          <Switch checked={!!fx.musicalMotion} onCheckedChange={(v) => setFx('musicalMotion', v)} />
        </Field>
        {fx.musicalMotion && (
          <p className="-mt-0.5 mb-1 text-[10.5px] text-subtle">
            {bpm ? `${Math.round(bpm)} BPM erkannt.` : 'Kein Tempo erkannt (Python-Analyse), es wird mit 120 BPM gerechnet.'} Refrains werden über die Abschnitte [Chorus] und [Hook] erkannt.
          </p>
        )}
        <Field label="Einpassen">
          <NativeSelect value={fx.fit} onChange={(e) => setFx('fit', e.target.value as BackgroundEffects['fit'])}>
            <option value="cover">Füllen</option>
            <option value="contain">Einpassen</option>
          </NativeSelect>
        </Field>
        <Field label="Zoom Start">
          <NumberField value={fx.zoomStart} min={1} max={1.5} step={0.005} onChange={(v) => setFx('zoomStart', v)} />
        </Field>
        <Field label="Zoom Ende">
          <NumberField value={fx.zoomEnd} min={1} max={1.5} step={0.005} onChange={(v) => setFx('zoomEnd', v)} />
        </Field>
        <Field label="Richtung">
          <NativeSelect value={fx.direction} onChange={(e) => setFx('direction', e.target.value as BackgroundEffects['direction'])}>
            <option value="none">Keine</option>
            <option value="left">Nach links</option>
            <option value="right">Nach rechts</option>
            <option value="up">Nach oben</option>
            <option value="down">Nach unten</option>
          </NativeSelect>
        </Field>
        {fx.direction !== 'none' && (
          <Field label="Weg">
            <NumberField value={fx.panAmount} min={0} max={0.15} step={0.005} onChange={(v) => setFx('panAmount', v)} />
          </Field>
        )}
        <Field label="Fokus X">
          <NumberField value={fx.focus.x} min={0} max={1} step={0.01} onChange={(v) => setFx('focus', { ...fx.focus, x: v })} />
        </Field>
        <Field label="Fokus Y">
          <NumberField value={fx.focus.y} min={0} max={1} step={0.01} onChange={(v) => setFx('focus', { ...fx.focus, y: v })} />
        </Field>
        <Field label="Überblendung" hint="Zwischen Abschnitts-Hintergründen">
          <NumberField value={fx.crossfadeMs} min={0} max={4000} step={50} unit="ms" onChange={(v) => setFx('crossfadeMs', v)} />
        </Field>
      </Section>
      <Section title="Bild">
        <Field label="Helligkeit">
          <NumberField value={fx.brightness} min={0.2} max={1.5} step={0.01} onChange={(v) => setFx('brightness', v)} />
        </Field>
        <Field label="Kontrast">
          <NumberField value={fx.contrast} min={0.5} max={1.5} step={0.01} onChange={(v) => setFx('contrast', v)} />
        </Field>
        <Field label="Sättigung">
          <NumberField value={fx.saturation} min={0} max={1.5} step={0.01} onChange={(v) => setFx('saturation', v)} />
        </Field>
        <Field label="Unschärfe">
          <NumberField value={fx.blur} min={0} max={60} step={0.5} unit="px" onChange={(v) => setFx('blur', v)} />
        </Field>
        <Field label="Abdunkeln">
          <NumberField value={fx.dim} min={0} max={0.9} step={0.01} onChange={(v) => setFx('dim', v)} />
        </Field>
        <Field label="Vignette">
          <NumberField value={fx.vignette} min={0} max={1} step={0.01} onChange={(v) => setFx('vignette', v)} />
        </Field>
        <Field label="Farbfilter">
          <ColorField value={fx.overlayColor} onChange={(v) => setFx('overlayColor', v)} />
        </Field>
        <Field label="Filterstärke">
          <NumberField value={fx.overlayOpacity} min={0} max={1} step={0.01} onChange={(v) => setFx('overlayOpacity', v)} />
        </Field>
        <Field label="Filmkorn">
          <NumberField value={fx.grain} min={0} max={0.5} step={0.01} onChange={(v) => setFx('grain', v)} />
        </Field>
        <Field label="Deckkraft">
          <NumberField value={fx.opacity} min={0} max={1} step={0.01} onChange={(v) => setFx('opacity', v)} />
        </Field>
      </Section>
      <Section title="Partikel" actions={<Switch checked={fx.particles.enabled} onCheckedChange={(v) => setFx('particles', { ...fx.particles, enabled: v })} />}>
        {fx.particles.enabled && (
          <>
            <Field label="Menge">
              <NumberField value={fx.particles.amount} min={0} max={1} step={0.01} onChange={(v) => setFx('particles', { ...fx.particles, amount: v })} />
            </Field>
            <Field label="Zufallswert" hint="Gleicher Wert = gleiches Ergebnis in jedem Render">
              <NumberField value={fx.particles.seed} min={0} max={9999} slider={false} onChange={(v) => setFx('particles', { ...fx.particles, seed: v })} />
            </Field>
          </>
        )}
      </Section>
    </>
  );
}

function LayoutSection() {
  const { tpl, setText, setLayout } = useTemplate();
  const project = useEditor((s) => s.project)!;
  const mutate = useEditor((s) => s.mutate);
  const t = tpl.text;
  const l = tpl.layout;
  return (
    <>
      <Section title="Position">
        <Field label="Horizontal">
          <NumberField value={t.position.x} min={0} max={1} step={0.01} onChange={(v) => setText('position', { ...t.position, x: v })} />
        </Field>
        <Field label="Vertikal">
          <NumberField value={t.position.y} min={0} max={1} step={0.01} onChange={(v) => setText('position', { ...t.position, y: v })} />
        </Field>
        <Field label="Max. Breite" hint="Anteil der Safe-Area-Breite">
          <NumberField value={t.maxWidth} min={0.2} max={1} step={0.01} onChange={(v) => setText('maxWidth', v)} />
        </Field>
        <Field label="Max. Zeilen">
          <NumberField value={l.maxLines} min={1} max={4} slider={false} onChange={(v) => setLayout('maxLines', v)} />
        </Field>
        <Field label="Waisen vermeiden" hint="Keine einzelnen Wörter in der letzten Zeile">
          <Switch checked={l.avoidOrphans} onCheckedChange={(v) => setLayout('avoidOrphans', v)} />
        </Field>
      </Section>
      <Section title="Safe Area">
        {(['top', 'bottom', 'left', 'right'] as const).map((k) => (
          <Field key={k} label={{ top: 'Oben', bottom: 'Unten', left: 'Links', right: 'Rechts' }[k]}>
            <NumberField value={l.safeArea[k]} min={0} max={0.3} step={0.005} onChange={(v) => setLayout('safeArea', { ...l.safeArea, [k]: v })} />
          </Field>
        ))}
      </Section>
      <Section title="Timing">
        <Field label="Globaler Offset" hint="Verschiebt alle Lyrics beim Rendern, ändert keine gespeicherten Zeiten">
          <NumberField value={project.timing.globalOffsetMs} min={-2000} max={2000} step={10} unit="ms" onChange={(v) => mutate((p) => void (p.timing.globalOffsetMs = v))} />
        </Field>
        <Field label="Vorlauf" hint="Zeile erscheint so viel vor dem ersten Wort">
          <NumberField value={project.timing.leadInMs} min={0} max={1000} step={10} unit="ms" onChange={(v) => mutate((p) => void (p.timing.leadInMs = v))} />
        </Field>
        <Field label="Nachlauf" hint="Zeile bleibt so lange nach dem letzten Wort">
          <NumberField value={l.tailMs} min={0} max={3000} step={50} unit="ms" onChange={(v) => setLayout('tailMs', v)} />
        </Field>
        <Field label="Halten bis" hint="Lücken bis zu dieser Länge werden überbrückt">
          <NumberField value={l.holdGapMs} min={0} max={5000} step={50} unit="ms" onChange={(v) => setLayout('holdGapMs', v)} />
        </Field>
        <Field label="Instrumental ab" hint="Längere Pausen zeigen keinen Text">
          <NumberField value={l.instrumentalGapMs} min={1000} max={20000} step={100} unit="ms" onChange={(v) => setLayout('instrumentalGapMs', v)} />
        </Field>
        <Field label="Mindestdauer">
          <NumberField value={l.minDisplayMs} min={300} max={4000} step={50} unit="ms" onChange={(v) => setLayout('minDisplayMs', v)} />
        </Field>
        <Field label="Lesetempo" hint="Warnung ab dieser Zeichenzahl pro Sekunde">
          <NumberField value={l.maxCharsPerSecond} min={8} max={40} step={1} unit="Z/s" onChange={(v) => setLayout('maxCharsPerSecond', v)} />
        </Field>
        <Field label="Abschnittsnamen">
          <Switch checked={l.showSectionLabels} onCheckedChange={(v) => setLayout('showSectionLabels', v)} />
        </Field>
      </Section>
    </>
  );
}

function TitleCardEditor({ which }: { which: 'intro' | 'outro' }) {
  const { tpl, setTpl } = useTemplate();
  const card = tpl[which];
  const set = (patch: Partial<TitleCard>) => setTpl((t) => void (t[which] = { ...t[which], ...patch }));
  return (
    <Section title={which === 'intro' ? 'Intro' : 'Outro'} actions={<Switch checked={card.enabled} onCheckedChange={(v) => set({ enabled: v })} />}>
      {card.enabled && (
        <>
          <Textarea rows={3} value={card.lines.join('\n')} onChange={(e) => set({ lines: e.target.value.split('\n') })} className="mb-1.5" />
          <p className="mb-1.5 text-[10.5px] text-subtle">Platzhalter: {'{title} {artist} {album} {year}'}</p>
          <Field label="Dauer">
            <NumberField value={card.durationMs} min={1000} max={15000} step={100} unit="ms" onChange={(v) => set({ durationMs: v })} />
          </Field>
          {which === 'intro' && <p className="text-[10.5px] text-subtle">Das Intro wird automatisch gekürzt, wenn der Gesang früher beginnt, und unter 1,5 s weggelassen.</p>}
        </>
      )}
    </Section>
  );
}

function SelectionSection() {
  const project = useEditor((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const mutate = useEditor((s) => s.mutate);
  const seek = usePlayback((s) => s.seek);
  const lines = project.lyrics.filter((l) => selection.lineIds.includes(l.id));
  if (!lines.length) return <div className="p-4 text-[12px] text-muted">Keine Zeile ausgewählt. Zeile in der Liste oder Timeline anklicken.</div>;
  if (lines.length > 1)
    return (
      <Section title={`${lines.length} Zeilen`}>
        <p className="text-[11.5px] text-muted">Mit Alt+←/→ gemeinsam verschieben, mit M zusammenführen.</p>
      </Section>
    );
  const line = lines[0]!;
  const setLine = (fn: (l: LyricLine) => LyricLine) =>
    mutate((p) => {
      const i = p.lyrics.findIndex((l) => l.id === line.id);
      if (i >= 0) p.lyrics[i] = fn(p.lyrics[i]!);
    });
  const ov = line.styleOverride ?? {};
  const setOv = (patch: Partial<TextStyle> | null) =>
    setLine((l) => {
      if (!patch) {
        const { styleOverride: _s, ...rest } = l;
        return rest;
      }
      return { ...l, styleOverride: { ...l.styleOverride, ...patch } };
    });
  return (
    <>
      <Section title="Zeile">
        <p className="mb-2 text-[12.5px] leading-snug">{line.text}</p>
        <Field label="Start">
          <TimeInput
            value={line.startMs}
            onChange={(v) => setLine((l) => ({ ...setLineTimes(l, v, Math.max(v + 100, isTimed(l) ? l.endMs : v + 2000)), source: 'manual' }))}
          />
        </Field>
        <Field label="Ende">
          <TimeInput value={line.endMs} onChange={(v) => setLine((l) => ({ ...setLineTimes(l, l.startMs, Math.max(l.startMs + 100, v)), source: 'manual' }))} />
        </Field>
        <div className="mt-1 flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => isTimed(line) && seek(line.startMs)}>
            Abspielen ab Start
          </Button>
        </div>
      </Section>
      <Section title="Wörter">
        <div className="space-y-0.5">
          {line.words.map((w, i) => (
            <div key={w.id} className={cn('grid grid-cols-[1fr_62px_62px] items-center gap-1 text-[11.5px]', w.issue && 'text-warn')}>
              <span className="truncate" title={w.issue?.heard ? `gehört: ${w.issue.heard}` : undefined}>
                {w.text}
              </span>
              <TimeInput
                compact
                value={w.startMs}
                onChange={(v) =>
                  setLine((l) => {
                    const words = l.words.map((x, j) => (j === i ? { ...x, startMs: v, endMs: Math.max(v + 1, x.endMs), source: 'manual' as const, reviewed: true } : x));
                    return lineBoundsFromWords({ ...l, words });
                  })
                }
              />
              <TimeInput
                compact
                value={w.endMs}
                onChange={(v) =>
                  setLine((l) => {
                    const words = l.words.map((x, j) => (j === i ? { ...x, endMs: Math.max(x.startMs + 1, v), source: 'manual' as const, reviewed: true } : x));
                    return lineBoundsFromWords({ ...l, words });
                  })
                }
              />
            </div>
          ))}
        </div>
      </Section>
      <Section
        title="Stil nur für diese Zeile"
        actions={
          line.styleOverride ? (
            <Tooltip label="Zurücksetzen">
              <Button size="icon-sm" variant="ghost" onClick={() => setOv(null)}>
                <RotateCcw />
              </Button>
            </Tooltip>
          ) : undefined
        }
      >
        <Field label="Größe">
          <NumberField value={ov.fontSize ?? project.template.text.fontSize} min={16} max={200} unit="px" onChange={(v) => setOv({ fontSize: v })} />
        </Field>
        <Field label="Vertikal">
          <NumberField value={ov.position?.y ?? project.template.text.position.y} min={0} max={1} step={0.01} onChange={(v) => setOv({ position: { x: ov.position?.x ?? project.template.text.position.x, y: v } })} />
        </Field>
        <Field label="Farbe">
          <ColorField value={ov.color ?? project.template.text.color} onChange={(v) => setOv({ color: v })} />
        </Field>
      </Section>
    </>
  );
}

function TimeInput({ value, onChange, compact }: { value: number; onChange: (ms: number) => void; compact?: boolean }) {
  const [text, setText] = useState(formatClock(value));
  useEffect(() => setText(formatClock(value)), [value]);
  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const v = parseTimestamp(text);
        if (v === null) setText(formatClock(value));
        else if (v !== value) onChange(v);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.max(0, value + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 100 : 10)));
        }
      }}
      className={cn('tabular h-6 w-full rounded border border-line bg-bg px-1.5 font-mono text-[11px] focus:border-accent/60 focus:outline-none', compact && 'px-1 text-[10.5px]')}
    />
  );
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'design', label: 'Text' },
  { id: 'background', label: 'Hintergrund' },
  { id: 'layout', label: 'Layout' },
  { id: 'titles', label: 'Titel' },
  { id: 'selection', label: 'Auswahl' },
];

export function Inspector() {
  const [tab, setTab] = useState<Tab>('design');
  const selCount = useEditor((s) => s.selection.lineIds.length);
  const { beginGesture, endGesture } = useEditor();
  // Selecting a line switches to the selection tab once.
  useEffect(() => {
    if (selCount) setTab((t) => (t === 'design' || t === 'selection' ? 'selection' : t));
  }, [selCount]);
  // Slider drags become one undo step.
  useEffect(() => {
    const up = () => endGesture();
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [endGesture]);
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-8 shrink-0 items-stretch gap-0.5 border-b border-line px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn('relative px-1.5 text-[11.5px] text-muted hover:text-fg', tab === t.id && 'text-fg after:absolute after:inset-x-1 after:-bottom-px after:h-[2px] after:bg-accent')}
          >
            {t.label}
            {t.id === 'selection' && selCount > 0 && <span className="ml-1 text-accent">{selCount}</span>}
          </button>
        ))}
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('[role="slider"], [data-orientation="horizontal"]')) beginGesture();
        }}
      >
        {tab === 'design' && (
          <>
            <TypographySection />
            <AnimationSection />
            <EffectsSection />
            <TemplateOptionsSection />
          </>
        )}
        {tab === 'background' && <BackgroundSection />}
        {tab === 'layout' && <LayoutSection />}
        {tab === 'titles' && (
          <>
            <TitleCardEditor which="intro" />
            <TitleCardEditor which="outro" />
          </>
        )}
        {tab === 'selection' && <SelectionSection />}
      </div>
    </div>
  );
}
