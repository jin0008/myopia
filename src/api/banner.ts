import { jsonFetchWithSession, uploadImageWithSession } from "../lib/fetch";
import { API_ROOT } from "./root";

export interface AdBanner {
  id: string;
  admin_name: string;
  is_ad: boolean;
  /** 커뮤니티 배너 모양. null 이면 앱이 그림 비율로 고른다. */
  layout: "wide" | "compact" | null;
  title: string;
  subtitle: string | null;
  badge_text: string | null;
  image_url: string;
  link_url: string;
  placement: string;
  /** 지난 30일 성적. 목록에서만 온다. */
  impressions30d?: number;
  clicks30d?: number;
  sort_order: number;
  active: boolean;
  start_at: string | null;
  end_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BannerInput {
  admin_name: string;
  is_ad?: boolean;
  /** "" = 자동. */
  layout?: "" | "wide" | "compact";
  title: string;
  subtitle?: string;
  badge_text?: string;
  image_url: string;
  link_url: string;
  placement?: string;
  sort_order?: number;
  active?: boolean;
  start_at?: string | null;
  end_at?: string | null;
}

export function listBanners(): Promise<AdBanner[]> {
  return jsonFetchWithSession(API_ROOT + "/banner");
}

export function getBanner(id: string): Promise<AdBanner> {
  return jsonFetchWithSession(API_ROOT + "/banner/" + id);
}

export function createBanner(data: BannerInput): Promise<AdBanner> {
  return jsonFetchWithSession(API_ROOT + "/banner", { method: "POST" }, data);
}

export function updateBanner(
  id: string,
  data: Partial<BannerInput>,
): Promise<AdBanner> {
  return jsonFetchWithSession(API_ROOT + "/banner/" + id, { method: "PATCH" }, data);
}

export function uploadBannerImage(file: File): Promise<{ url: string }> {
  return uploadImageWithSession(API_ROOT + "/banner/upload", file);
}

export function deleteBanner(id: string): Promise<void> {
  return jsonFetchWithSession(
    API_ROOT + "/banner/" + id,
    { method: "DELETE" },
    undefined,
    false,
  );
}
