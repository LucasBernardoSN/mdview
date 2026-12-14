import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DISMISS_MS,
  INSTALL_DISMISSED_KEY,
  type InstallUi,
  installPlatform,
  isDismissed,
  rememberDismissal,
  setupInstall,
} from '../../src/ui/install';

const nav = (userAgent: string, platform = '', maxTouchPoints = 0) => ({
  userAgent,
  platform,
  maxTouchPoints,
});

describe('installPlatform', () => {
  it('reconhece o Android pelo userAgentData ou pelo user agent', () => {
    expect(
      installPlatform({
        ...nav('Mozilla/5.0 (Linux; K)'),
        userAgentData: { platform: 'Android' },
      }),
    ).toBe('android');
    expect(
      installPlatform(nav('Mozilla/5.0 (Linux; Android 14; Pixel 8)')),
    ).toBe('android');
  });

  it('reconhece iPhone e iPad, inclusive o iPad que se apresenta como Mac', () => {
    expect(
      installPlatform(
        nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'),
      ),
    ).toBe('ios');
    expect(
      installPlatform(
        nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5),
      ),
    ).toBe('ios');
  });

  it('deixa de fora o desktop, inclusive o Mac', () => {
    expect(
      installPlatform(
        nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0),
      ),
    ).toBe('other');
    expect(
      installPlatform(nav('Mozilla/5.0 (X11; Linux x86_64)', 'Linux x86_64')),
    ).toBe('other');
  });
});

describe('recusa', () => {
  beforeEach(() => localStorage.clear());

  it('vale por 7 dias', () => {
    expect(isDismissed(localStorage, 1000)).toBe(false);
    rememberDismissal(localStorage, 1000);
    expect(isDismissed(localStorage, 1000 + DISMISS_MS - 1)).toBe(true);
    expect(isDismissed(localStorage, 1000 + DISMISS_MS)).toBe(false);
  });

  it('ignora valor inválido', () => {
    localStorage.setItem(INSTALL_DISMISSED_KEY, 'ontem');
    expect(isDismissed()).toBe(false);
  });
});

describe('setupInstall', () => {
  let ui: InstallUi;
  /** Ouvintes que cada teste deixa na window, removidos ao fim dele. */
  let listeners: Parameters<typeof window.addEventListener>[] = [];

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = `
      <aside id="banner" hidden>
        <p data-platform="android">android</p>
        <p data-platform="ios">ios</p>
        <button id="dismiss"></button>
        <button id="accept" data-platform="android"></button>
      </aside>
      <button id="button" hidden></button>
      <div id="hint" popover></div>`;
    const get = <T extends HTMLElement>(id: string) =>
      document.getElementById(id) as T;
    ui = {
      banner: get('banner'),
      accept: get('accept'),
      dismiss: get('dismiss'),
      button: get('button'),
      hint: get('hint'),
    };
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const add = window.addEventListener.bind(window);
    vi.spyOn(window, 'addEventListener').mockImplementation((...args) => {
      listeners.push(args);
      add(...args);
    });
  });

  afterEach(() => {
    for (const [type, listener] of listeners) {
      window.removeEventListener(type, listener);
    }
    listeners = [];
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Evento falso do Chromium, com o resultado do diálogo nativo. */
  function fireInstallPrompt(outcome: 'accepted' | 'dismissed') {
    const event = Object.assign(
      new Event('beforeinstallprompt', { cancelable: true }),
      {
        prompt: vi.fn(() => Promise.resolve()),
        userChoice: Promise.resolve({ outcome }),
      },
    );
    window.dispatchEvent(event);
    return event;
  }

  const text = (selector: string) =>
    [...ui.banner.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => !element.hidden)
      .map((element) => element.textContent);

  it('no Android espera o evento, cancela a mini-infobar e instala', async () => {
    setupInstall(ui, 'android');
    expect(ui.banner.hidden).toBe(true);
    const event = fireInstallPrompt('accepted');
    expect(event.defaultPrevented).toBe(true);
    expect(ui.banner.hidden).toBe(false);
    expect(ui.button.hidden).toBe(false);
    expect(text('p')).toEqual(['android']);

    ui.accept.click();
    await Promise.resolve();
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(ui.banner.hidden).toBe(true);
    expect(ui.button.hidden).toBe(true);
  });

  it('"Agora não" esconde o banner por 7 dias e mantém o botão', () => {
    setupInstall(ui, 'android');
    fireInstallPrompt('accepted');
    ui.dismiss.click();
    expect(ui.banner.hidden).toBe(true);
    expect(ui.button.hidden).toBe(false);
    expect(isDismissed()).toBe(true);
  });

  it('recusa no diálogo nativo conta como "Agora não"', async () => {
    setupInstall(ui, 'android');
    fireInstallPrompt('dismissed');
    ui.button.click();
    await new Promise((done) => setTimeout(done));
    expect(isDismissed()).toBe(true);
  });

  it('com recusa recente mostra só o botão', () => {
    rememberDismissal();
    setupInstall(ui, 'android');
    fireInstallPrompt('accepted');
    expect(ui.banner.hidden).toBe(true);
    expect(ui.button.hidden).toBe(false);
  });

  it('appinstalled esconde tudo', () => {
    setupInstall(ui, 'android');
    fireInstallPrompt('accepted');
    window.dispatchEvent(new Event('appinstalled'));
    expect(ui.banner.hidden).toBe(true);
    expect(ui.button.hidden).toBe(true);
  });

  it('no iOS mostra a instrução sem esperar evento', () => {
    setupInstall(ui, 'ios');
    expect(ui.banner.hidden).toBe(false);
    expect(ui.button.hidden).toBe(false);
    expect(text('p')).toEqual(['ios']);
    expect(ui.accept.hidden).toBe(true);
  });

  it('no desktop e no app instalado não faz nada', () => {
    setupInstall(ui, 'other');
    const event = fireInstallPrompt('accepted');
    expect(event.defaultPrevented).toBe(false);
    expect(ui.banner.hidden).toBe(true);

    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    setupInstall(ui, 'ios');
    expect(ui.banner.hidden).toBe(true);
    expect(ui.button.hidden).toBe(true);
  });
});
