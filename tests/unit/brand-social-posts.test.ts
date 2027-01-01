import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NamedStop, bufferClient, planWeek, postInput, readState, waitLive } from '../../scripts/brand_social/buffer_queue.mjs';
import { aiRecord, carouselFor, carouselPages, hashtagsFresh, postLink, postText, roomInQueue, sentenceCase, videoFor } from '../../scripts/brand_social/posts.mjs';
import { concatSeconds, synth } from '../../scripts/brand_social/music.mjs';
import { readAiAnswer } from '../../scripts/brand_social/render_posts.mjs';

const angles = JSON.parse(readFileSync('data/pinterest/angles.json', 'utf8'));
const plan = JSON.parse(readFileSync('data/brand-social/plan.json', 'utf8'));
const hashtagDoc = JSON.parse(readFileSync('data/brand-social/hashtags.json', 'utf8'));
const tags: string[] = hashtagDoc.sets['wedding-day'].map((t: { tag: string }) => t.tag);

describe('brand social posts are made from the approved pin copy (spry brain, 8 Nov 2026)', () => {
  it('makes a 6-slide carousel from four approved angles, free planner first', () => {
    const pages = carouselPages(angles);
    expect(pages.length).toBeGreaterThanOrEqual(10);
    const c = carouselFor('/guides/wedding-day-timeline', angles, 'Wedding Day Timeline', tags)!;
    expect(c.slides.map((s: { kind: string }) => s.kind)).toEqual(['cover', 'point', 'point', 'point', 'point', 'close']);
    const approved = angles['/guides/wedding-day-timeline'].slice(0, 4).map((a: { headline: string }) => sentenceCase(a.headline.replace(/\s+/g, ' ')));
    expect(c.slides.slice(1, 5).map((s: { headline: string }) => s.headline)).toEqual(approved);
    const close = c.slides[5];
    expect(close.primary).toMatch(/^Open the free wedding planner/);
    expect(close.secondary).toMatch(/\$9/);
    expect(c.caption).toContain('link in bio');
    const ig = postText(c, 'instagram');
    for (const t of tags) expect(ig).toContain(t);
    expect(postText(c, 'tiktok', 5).match(/#\w+/g)).toHaveLength(5);
  });

  it('prints no price but the approved $9 on any carousel', () => {
    for (const p of carouselPages(angles)) {
      const c = carouselFor(p, angles, 'Page', tags)!;
      const prices = JSON.stringify(c).match(/\$\d+/g) ?? [];
      expect(prices.every((x) => x === '$9'), p).toBe(true);
    }
  });

  it('keeps capitals after a question mark and on acronyms', () => {
    expect(sentenceCase('Eloping? Know the Waiting Period Before You Pick a Date')).toBe('Eloping? Know the waiting period before you pick a date');
    expect(sentenceCase('Print the DIY Wedding PDF')).toBe('Print the DIY wedding PDF');
  });

  it('gives each week a different planner video and a counted link', () => {
    expect(videoFor(0, tags).picks).not.toEqual(videoFor(1, tags).picks);
    expect(new URL(postLink('/free-wedding-planner', 'instagram', 'x')).searchParams.get('utm_source')).toBe('instagram');
  });
});

describe('the Buffer queue stays inside the free plan', () => {
  const carousels = ['a', 'b', 'c', 'd'].map((id) => ({ id, type: 'carousel', madeWithAI: false }));
  const video = { id: 'v', type: 'video', madeWithAI: true };
  const state = (ig: number, tt: number, org = ig + tt) => ({ orgLimit: 10, orgScheduled: org, channels: { instagram: { scheduled: ig }, tiktok: { scheduled: tt } } });

  it('never queues past 3 per channel or 10 in the organisation', () => {
    expect(roomInQueue({ channelScheduled: 1, orgScheduled: 2, perChannelMax: 3, orgLimit: 10 })).toBe(2);
    expect(roomInQueue({ channelScheduled: 0, orgScheduled: 9, perChannelMax: 3, orgLimit: 10 })).toBe(1);
    const picks = planWeek({ plan, carousels, video, ledger: { posts: {} }, week: 5, state: state(0, 0, 8), roomInQueue });
    expect(picks.instagram.length + picks.tiktok.length).toBe(2);
  });

  it('puts the video first, never posts a post twice and stops at the week count', () => {
    const picks = planWeek({ plan, carousels, video, ledger: { posts: { a: { instagram: { week: 4 } } } }, week: 5, state: state(0, 0), roomInQueue });
    expect(picks.instagram.map((p: { id: string }) => p.id)).toEqual(['v', 'b', 'c']);
    expect(picks.tiktok.map((p: { id: string }) => p.id)).toEqual(['v', 'a', 'b']);
    const done = planWeek({ plan, carousels, video, ledger: { posts: { v: { instagram: { week: 5 } }, b: { instagram: { week: 5 } }, c: { instagram: { week: 5 } } } }, week: 5, state: state(0, 0), roomInQueue });
    expect(done.instagram).toEqual([]);
  });

  it('builds an Instagram carousel, a reel and a TikTok post Buffer accepts', () => {
    const c = carouselFor('/guides/wedding-day-timeline', angles, 'Wedding Day Timeline', tags)!;
    const url = (p: { id: string }, f: string) => `https://weddingplannerfree.com/social/${p.id}/${f}`;
    const ig = postInput(c, 'instagram', 'ch1', url);
    expect(ig.metadata.instagram.type).toBe('post'); // Buffer refuses 'carousel' (18 Nov 2026 live run)
    expect(ig.assets).toHaveLength(6);
    expect(ig.mode).toBe('addToQueue');
    const reel = postInput({ ...videoFor(0, tags), madeWithAI: true }, 'instagram', 'ch1', url);
    expect(reel.metadata.instagram.type).toBe('reel');
    expect(reel.assets[0].video.url).toMatch(/video\.mp4$/);
    expect(Object.keys(reel.assets[0].video)).toEqual(['url']); // Buffer refuses thumbnailUrl (18 Nov 2026 live run)
    const tt = postInput(c, 'tiktok', 'ch2', url);
    expect(tt.metadata.tiktok.title.length).toBeLessThanOrEqual(90);
  });

  it('names its stops: refused token, files not live', async () => {
    const refused = bufferClient('t', (async () => new Response('', { status: 401 })) as typeof fetch);
    await expect(refused('{x}')).rejects.toMatchObject({ code: 'BUFFER_TOKEN_REFUSED' });
    await expect(waitLive(['https://x/y.jpg'], { waitMs: 0, fetchImpl: (async () => new Response('', { status: 404 })) as typeof fetch })).rejects.toBeInstanceOf(NamedStop);
  });

  it('defers only missing media on the first pass and fails a persistent missing file or an empty input', async () => {
    const options = { waitMs: 0, fetchImpl: (async () => new Response('', { status: 404 })) as typeof fetch };
    const urls = ['https://x/post.jpg'];
    await expect(waitLive(urls, { ...options, deferMissing: true })).rejects.toMatchObject({ code: 'BRAND_SOCIAL_MEDIA_NOT_LIVE', exitCode: 0 });
    await expect(waitLive(urls, options)).rejects.toMatchObject({ code: 'BRAND_SOCIAL_MEDIA_NOT_LIVE', exitCode: 1 });
    await expect(waitLive(urls, { ...options, deferMissing: true, fetchImpl: (async () => new Response('', { status: 503 })) as typeof fetch })).rejects.toMatchObject({ exitCode: 1 });
    await expect(waitLive([], options)).rejects.toMatchObject({ code: 'BRAND_SOCIAL_NO_MEDIA', exitCode: 1 });
  });

  it('switched off, draws and queues nothing and says so', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'bs-')), 'plan.json');
    writeFileSync(file, JSON.stringify({ ...plan, enabled: false }));
    const out = execFileSync('node', ['scripts/brand_social/queue_posts.mjs', '--queue'], { encoding: 'utf8', env: { ...process.env, BRAND_SOCIAL_PLAN: file, BUFFER_BRANDS_ACCESS_TOKEN: '' } });
    expect(out).toMatch(/^OUTPUT brand-social queue \(Dream Wedding\): OFF/);
  });
});

describe('every post answers "made with AI: yes or no"; no answer, no load', () => {
  const url = (p: { id: string }, f: string) => `https://weddingplannerfree.com/social/${p.id}/${f}`;
  const video = videoFor(0, tags);
  const state = { orgLimit: 10, orgScheduled: 0, channels: { instagram: { scheduled: 0 }, tiktok: { scheduled: 0 } } };

  it('refuses a post with no true or false answer on either channel, and never reads it as "no"', () => {
    for (const platform of ['instagram', 'tiktok'] as const) {
      for (const madeWithAI of [undefined, null, 'no']) {
        expect(() => postInput({ ...video, madeWithAI } as never, platform, 'ch', url)).toThrow(/BRAND_SOCIAL_NO_AI_ANSWER/);
      }
    }
  });

  it('sends Buffer the answer on the record, yes or no', () => {
    for (const madeWithAI of [true, false]) {
      expect(postInput({ ...video, madeWithAI }, 'instagram', 'ch', url).metadata.instagram.isAiGenerated).toBe(madeWithAI);
      expect(postInput({ ...video, madeWithAI }, 'tiktok', 'ch', url).metadata.tiktok.isAiGenerated).toBe(madeWithAI);
    }
    const carousel = carouselFor('/guides/wedding-day-timeline', angles, 'Wedding Day Timeline', tags)!;
    expect(carousel.madeWithAI).toBe(false);
  });

  it('ends an AI-made caption with "Made with AI" and adds nothing to the others', () => {
    for (const platform of ['instagram', 'tiktok'] as const) {
      expect(postText({ ...video, madeWithAI: true }, platform).split('\n').at(-1)).toBe('Made with AI');
      expect(postText({ ...video, madeWithAI: false }, platform)).not.toContain('Made with AI');
    }
  });

  it('holds only the unanswered post and plans the rest', () => {
    const picks = planWeek({ plan, carousels: [{ id: 'a', type: 'carousel', madeWithAI: false }, { id: 'old', type: 'carousel' }], video: { id: 'v', type: 'video' }, ledger: { posts: {} }, week: 5, state, roomInQueue });
    expect(picks.instagram.map((p: { id: string }) => p.id)).toEqual(['a']);
    expect(picks.tiktok.map((p: { id: string }) => p.id)).toEqual(['a']);
  });

  it('takes the video answer from what the recorded screen said, or has none', () => {
    expect(aiRecord('ai')).toEqual({ madeWithAI: true, readBy: 'ai' });
    expect(aiRecord('fixed')).toEqual({ madeWithAI: false, readBy: 'fixed' });
    expect(aiRecord(null)).toBeNull();
    expect(aiRecord('')).toBeNull();
    const out = mkdtempSync(join(tmpdir(), 'bs-ai-'));
    const put = (id: string, body: string) => { mkdirSync(join(out, id)); writeFileSync(join(out, id, 'ai.json'), body); };
    put('yes', JSON.stringify(aiRecord('ai')));
    put('no', JSON.stringify(aiRecord('fixed')));
    put('word', '{"madeWithAI":"no"}');
    put('broken', '{');
    expect([readAiAnswer('yes', out), readAiAnswer('no', out)]).toEqual([true, false]);
    for (const id of ['word', 'broken', 'never-recorded']) expect(readAiAnswer(id, out)).toBeUndefined();
  });

  // The real entrypoint, with Buffer and the media files stood in for: nothing leaves this machine, and
  // createPost answers with an error so the ledger is never written.
  it('the real queue run holds a video with no answer, says so, is red, and still loads the rest', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bs-'));
    const file = join(dir, 'plan.json');
    writeFileSync(file, JSON.stringify({ ...plan, enabled: true }));
    const stub = join(dir, 'buffer-stub.mjs');
    writeFileSync(stub, `
      let clock = ${Date.parse('2026-04-06T12:00:00Z')}; // a week with no recorded video
      Date.now = () => clock;
      globalThis.fetch = async (url, init) => {
        if (!String(url).includes('api.buffer.com')) {
          clock += 3_600_000; // the media wait is over after one look
          return new Response('', { status: Number(process.env.STUB_MEDIA) });
        }
        const { query, variables } = JSON.parse(init.body);
        const reply = (data) => new Response(JSON.stringify(data), { status: 200 });
        if (query.includes('account')) return reply({ data: { account: { organizations: [{ id: 'o', limits: { scheduledPosts: 10 } }] } } });
        if (query.includes('channels(')) return reply({ data: { channels: ${JSON.stringify(Object.values(plan.channels).map((c, i) => ({ id: `ch${i}`, ...(c as object) })))} } });
        if (query.includes('posts(')) return reply({ data: { posts: { edges: [] } } });
        console.log('SENT ' + JSON.stringify(variables));
        return reply({ errors: [{ message: 'stub stops here' }] });
      };
    `);
    const queue = (media: string) => spawnSync('node', ['--import', stub, 'scripts/brand_social/queue_posts.mjs', '--queue'], {
      encoding: 'utf8',
      env: { ...process.env, BRAND_SOCIAL_PLAN: file, BUFFER_BRANDS_ACCESS_TOKEN: 'stub', BRAND_SOCIAL_DEFER_MEDIA: '1', STUB_MEDIA: media },
    });
    const run = queue('200');
    expect(run.stderr).toMatch(/NAMED STOP: BRAND_SOCIAL_NO_AI_ANSWER - dw-planner-video-w13 held/);
    expect(run.stdout).toMatch(/^SENT .*"isAiGenerated":false/m);
    expect(run.stdout).not.toContain('dw-planner-video-w13');
    expect(run.status).toBe(1);
    // A run that would otherwise end quietly (the files deploy later, exit 0) stays red while a post is held.
    const later = queue('404');
    expect(later.stderr).toMatch(/NAMED STOP: BRAND_SOCIAL_MEDIA_NOT_LIVE/);
    expect(later.status).toBe(1);
  });
});

describe('switched on with no token', () => {
  it('is the named stop BUFFER_TOKEN_MISSING and a red run, not a quiet pass', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'bs-')), 'plan.json');
    writeFileSync(file, JSON.stringify({ ...plan, enabled: true }));
    const run = spawnSync('node', ['scripts/brand_social/queue_posts.mjs', '--queue'], {
      encoding: 'utf8',
      env: { ...process.env, BRAND_SOCIAL_PLAN: file, BUFFER_BRANDS_ACCESS_TOKEN: '' },
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/NAMED STOP: BUFFER_TOKEN_MISSING.*nothing queued/);
  });
});

describe('researched hashtags and original music', () => {
  it('every set mixes broad, mid (100k-2M) and niche tags with a count and date, and expires monthly', () => {
    for (const [name, set] of Object.entries(hashtagDoc.sets) as [string, { tag: string; tier: string; posts: number; as_of: string }[]][]) {
      expect(set.filter((t) => t.tier === 'broad').length, name).toBe(2);
      const mid = set.filter((t) => t.tier === 'mid');
      expect(mid.length, name).toBeGreaterThanOrEqual(3);
      for (const t of mid) expect(t.posts >= 100_000 && t.posts <= 2_000_000, t.tag).toBe(true);
      for (const t of set) { expect(t.tag).toMatch(/^#[a-z0-9]+$/); expect(t.as_of).toMatch(/^\d{4}-\d\d-\d\d$/); }
    }
    expect(hashtagsFresh(hashtagDoc, hashtagDoc.read_on)).toBe(true);
    const after = new Date(Date.parse(hashtagDoc.refresh_by) + 86_400_000);
    expect(hashtagsFresh(hashtagDoc, after)).toBe(false);
  });

  it('makes the same non-silent track for the same week, and a different one next week', () => {
    const a = synth({ preset: 'dream-wedding', seconds: 4, week: 0 })[0];
    const b = synth({ preset: 'dream-wedding', seconds: 4, week: 0 })[0];
    const c = synth({ preset: 'dream-wedding', seconds: 4, week: 1 })[0];
    const rms = Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
    expect(rms).toBeGreaterThan(0.01);
    expect(Array.from(a.slice(0, 2000))).toEqual(Array.from(b.slice(0, 2000)));
    expect(Array.from(a.slice(44100, 46000))).not.toEqual(Array.from(c.slice(44100, 46000)));
  });
});

describe('the weekly job runs as CI runs it (18 Nov 2026: Node 20 could not load the pin copy)', () => {
  it('the real entrypoint loads the whole pin-copy chain and names the week it would draw', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'bs-')), 'plan.json');
    writeFileSync(file, JSON.stringify({ ...plan, enabled: true }));
    const out = execFileSync('node', ['scripts/brand_social/queue_posts.mjs', '--render'], { encoding: 'utf8', env: { ...process.env, BRAND_SOCIAL_PLAN: file, BRAND_SOCIAL_DRY_RUN: '1' } });
    expect(out).toMatch(/^OUTPUT brand-social render \(Dream Wedding\): dry run - would draw dw-planner-video-w\d+, dw-/);
  });

  it('the workflow uses the Node the pin drip uses (it loads the same .ts data)', () => {
    const major = (f: string) => Number(readFileSync(f, 'utf8').match(/node-version:\s*'?(\d+)/)![1]);
    expect(major('.github/workflows/brand-social-posts.yml')).toBe(major('.github/workflows/pinterest-drip.yml'));
    expect(major('.github/workflows/brand-social-posts.yml')).toBeGreaterThanOrEqual(22);
  });
});

describe('reading the Buffer queue (18 Nov 2026: a multi-status filter answered 0 while 6 were scheduled)', () => {
  it('counts every scheduled post even though Buffer drops multi-status filters', async () => {
    const posts = [{ id: 'a', channelId: 'ig', status: 'scheduled' }, { id: 'b', channelId: 'ig', status: 'scheduled' }, { id: 'c', channelId: 'tt', status: 'sending' }];
    const call = async (q: string) => {
      if (q.includes('account')) return { account: { organizations: [{ id: 'o', limits: { scheduledPosts: 10 } }] } };
      if (q.includes('channels')) return { channels: [{ id: 'ig', service: 'instagram', name: 'dreamweddingbuilder' }, { id: 'tt', service: 'tiktok', name: 'dreamweddingbuilder' }] };
      const wanted = q.match(/status:\[([^\]]*)\]/)![1].split(',').map((x) => x.trim());
      if (wanted.length !== 1) return { posts: { edges: [] } }; // what the real API does
      return { posts: { edges: posts.filter((p) => p.status === wanted[0]).map((node) => ({ node })) } };
    };
    const state = await readState(call, plan);
    expect(state.orgScheduled).toBe(3);
    expect(state.channels.instagram.scheduled).toBe(2);
    expect(state.channels.tiktok.scheduled).toBe(1);
  });
});

describe('the renderer needs only what the job installs (18 Nov 2026: ffprobe missing from the static ffmpeg)', () => {
  it('reads the video length from the concat list', () => {
    expect(concatSeconds("file 'a.png'\nduration 2.6\nfile 'b.png'\nduration 0.4\nfile 'c.png'\nduration 3\nfile 'c.png'\n")).toBeCloseTo(6, 5);
    expect(() => concatSeconds("file 'a.png'\n")).toThrow();
  });
  it('spawns no binary but ffmpeg', () => {
    const src = readFileSync('scripts/brand_social/render_posts.mjs', 'utf8');
    const bins = new Set([...src.matchAll(/exec(?:File)?Sync\('([^']+)'/g)].map((m) => m[1]));
    expect([...bins]).toEqual(['ffmpeg']);
  });
});
