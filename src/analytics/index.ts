import {
  PublishAnalyticsClient,
  type MiniGameLaunchOptionsSnapshot,
} from '@gp/publish-sdk';

import { BACKEND_BASE_URL, GAME_KEY } from '@/config/CloudConfig';
import { Platform } from '@/core/PlatformService';

declare const __APP_VERSION__: string | undefined;

type EventParamValue = string | number | boolean | null | undefined;
type AnalyticsParams = Record<string, EventParamValue>;

export interface AnalyticsAdContext {
  adUnitId: string;
  scene: string;
  adType: string;
  levelId?: number | string;
  extra?: Record<string, string | number | boolean>;
}

type LevelEvent = {
  levelId: number | string;
  levelName?: string;
  mode?: string;
  durationMs?: number;
  reason?: string;
  extra?: Record<string, string | number | boolean>;
};

type TutorialEvent = {
  stepId: string;
  stepIndex?: number;
  status?: string;
  isForce?: boolean;
  extra?: Record<string, string | number | boolean>;
};

const client = new PublishAnalyticsClient();

function track(eventName: string, params: AnalyticsParams = {}): void {
  client.track(eventName, params);
}

function flattenExtra(
  params: Record<string, unknown>,
  extra?: Record<string, string | number | boolean>,
): Record<string, unknown> {
  if (!extra) return params;
  return { ...params, ...extra };
}

function adExtra(context: AnalyticsAdContext, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return flattenExtra({
    level_id: context.levelId == null ? null : String(context.levelId),
    ...extra,
  }, context.extra);
}

export const analytics = {
  track,

  flush(): Promise<boolean> {
    return client.flush();
  },

  trackSessionStart(params: AnalyticsParams): void {
    const entry = String(params.entry || 'main');
    const cloudStatus = String(params.cloud_status || 'unknown');
    client.trackSessionStart(entry, cloudStatus, params);
    void client.flush();
  },

  trackSessionEnd(reasonOrParams?: string | AnalyticsParams): void {
    const reason = typeof reasonOrParams === 'string'
      ? reasonOrParams
      : String(reasonOrParams?.reason || 'app-hide');
    client.trackSessionEnd(reason);
    void client.flush();
  },

  trackAppShow(params: AnalyticsParams, launchOptions?: MiniGameLaunchOptionsSnapshot | null): void {
    const bgMs = Number(params.background_ms || 0);
    client.trackAppShow(bgMs, launchOptions ?? null);
    void client.flush();
  },

  trackAppError(error: unknown, params: AnalyticsParams = {}): void {
    const err = error as { name?: string; message?: string; stack?: string; errMsg?: string };
    const message = String(err?.message || err?.errMsg || error || 'unknown');
    const source = String(params.source || err?.name || 'js');
    const stack = err?.stack ? String(err.stack).slice(0, 480) : '';
    client.trackAppError(message, source, stack);
  },

  trackLevelStart(event: LevelEvent): void {
    client.trackLevelStart(event.levelId, flattenExtra({
      level_name: event.levelName || '',
      mode: event.mode || 'level',
    }, event.extra));
  },

  trackLevelClear(event: LevelEvent): void {
    client.trackLevelClear(event.levelId, event.durationMs ?? 0, flattenExtra({
      level_name: event.levelName || '',
      mode: event.mode || 'level',
    }, event.extra));
  },

  trackLevelFail(event: LevelEvent): void {
    client.trackLevelFail(event.levelId, event.reason || 'unknown', event.durationMs ?? 0, flattenExtra({
      level_name: event.levelName || '',
      mode: event.mode || 'level',
    }, event.extra));
  },

  trackTutorialStep(event: TutorialEvent): void {
    client.trackTutorialStep(event.stepId, flattenExtra({
      step_index: event.stepIndex ?? 0,
      status: event.status || '',
      is_force: !!event.isForce,
    }, event.extra), false);
  },

  trackAdRequest(context: AnalyticsAdContext): void {
    client.trackAdRequest(context.scene, context.adType, context.adUnitId, adExtra(context));
  },

  trackAdShow(context: AnalyticsAdContext): void {
    client.trackAdShow(context.scene, context.adType, context.adUnitId, adExtra(context));
  },

  trackAdError(context: AnalyticsAdContext, error: { errCode?: number; errMsg?: string }): void {
    client.trackAdError(
      context.scene,
      error.errCode ?? -1,
      error.errMsg || 'unknown',
      context.adType,
      context.adUnitId,
      adExtra(context),
    );
  },

  trackAdClose(context: AnalyticsAdContext, params: AnalyticsParams = {}): void {
    const completed = Boolean(params.completed ?? params.is_ended ?? params.isEnded ?? false);
    client.trackAdClose(context.scene, completed, context.adType, context.adUnitId, adExtra(context, params));
  },

  trackShareAppMessage(source: string, params: AnalyticsParams = {}): void {
    client.trackShare(source, { source, channel: 'app_message', ...params });
  },

  trackShareTimeline(source: string, params: AnalyticsParams = {}): void {
    client.track('share_timeline', { source, channel: 'timeline', ...params });
  },
};

let inited = false;
let flushTimer: ReturnType<typeof setInterval> | null = null;

export function initAnalytics(opts?: { endpoint?: string; userId?: string; debug?: boolean }): void {
  if (inited) return;

  const appVersion = typeof __APP_VERSION__ === 'string' && __APP_VERSION__
    ? __APP_VERSION__
    : '1.0.1';

  const sys = Platform.getSystemInfoSync() || {};
  client.init({
    gameKey: GAME_KEY,
    platform: mapPlatform(),
    appVersion,
    primaryOrigin: BACKEND_BASE_URL,
    autoCaptureAttribution: true,
    autoRefreshNetwork: true,
    storage: {
      get: Platform.getStorageSync.bind(Platform),
      set: Platform.setStorageSync.bind(Platform),
      remove: Platform.removeStorageSync.bind(Platform),
    },
    transport: {
      request: async (req) => {
        const res = await Platform.request({
          url: req.url,
          method: req.method,
          headers: req.headers,
          data: req.data,
          timeoutMs: req.timeoutMs,
        });
        return { statusCode: res.statusCode, data: res.data };
      },
    },
    device: {
      brand: String(sys.brand || sys.deviceBrand || ''),
      model: String(sys.model || sys.deviceModel || ''),
      system: String(sys.system || ''),
      sdk_version: String(sys.SDKVersion || sys.sdkVersion || ''),
      screen_w: Number(sys.screenWidth) || 0,
      screen_h: Number(sys.screenHeight) || 0,
    },
  });

  client.installGlobalErrorHook();

  if (opts?.userId) {
    client.setUserId(opts.userId, { trackLogin: false });
  }

  Platform.onHide(() => {
    void client.flush();
  });

  if (flushTimer === null) {
    flushTimer = setInterval(() => {
      if (client.getPendingCount() > 0) {
        void client.flush();
      }
    }, 15_000);
  }

  inited = true;
}

export function setAnalyticsUserId(userId: string): void {
  if (!inited) return;
  client.setUserId(userId || '');
  void client.flush();
}

function mapPlatform(): string {
  if (Platform.isWechat) return 'wechat';
  if (Platform.isDouyin) return 'douyin';
  if (Platform.isMinigame) return 'unknown';
  return 'h5';
}
