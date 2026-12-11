"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertCircle,
  Film,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import {
  ALLOWED_THUMBNAIL_CONTENT_TYPES,
  ALLOWED_VIDEO_CONTENT_TYPES,
  MAX_THUMBNAIL_SIZE_BYTES,
  MAX_VIDEO_SIZE_BYTES,
} from "@/lib/validation/schemas";
import type { ContentItemWithPlatforms } from "@/types/content";

export interface MediaUploaderProps {
  contentId: string;
  videoKey: string | null;
  thumbnailKey: string | null;
  videoDurationSec: number | null;
  videoSizeBytes: number | null;
  onItemUpdated: (updated: ContentItemWithPlatforms) => void;
}

interface UploadProgressState {
  kind: "video" | "thumbnail";
  loaded: number;
  total: number;
  percent: number;
  fileName: string;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return "00:00";
  }
  const wholeSeconds = Math.round(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remaining = wholeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

function formatMegabytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) {
    return "0.0 MB";
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function resolveMimeType(
  file: File,
  kind: "video" | "thumbnail",
): string | null {
  const allowed: readonly string[] =
    kind === "video"
      ? ALLOWED_VIDEO_CONTENT_TYPES
      : ALLOWED_THUMBNAIL_CONTENT_TYPES;

  if (file.type && allowed.includes(file.type)) {
    return file.type;
  }

  const ext = file.name.split(".").pop()?.toLowerCase();
  if (kind === "video") {
    if (ext === "mp4") return "video/mp4";
    if (ext === "mov") return "video/quicktime";
    return null;
  }

  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return null;
}

function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";

    let settled = false;
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(value);
    };

    const timeoutId = window.setTimeout(() => finish(null), 5000);

    video.onloadedmetadata = () => {
      const duration =
        Number.isFinite(video.duration) && video.duration >= 0
          ? Number(video.duration.toFixed(2))
          : null;
      finish(duration);
    };

    video.onerror = () => {
      finish(null);
    };

    video.src = objectUrl;
  });
}

async function requestPresignedViewUrl(
  objectKey: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch("/api/media/presign-view", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ objectKey }),
    signal,
  });

  const payload = (await response.json().catch(() => null)) as {
    viewUrl?: string;
    error?: string;
  } | null;

  if (!response.ok || !payload?.viewUrl) {
    throw new Error(payload?.error ?? "Unable to load media preview URL.");
  }

  return payload.viewUrl;
}

export function MediaUploader({
  contentId,
  videoKey,
  thumbnailKey,
  videoDurationSec,
  videoSizeBytes,
  onItemUpdated,
}: MediaUploaderProps) {
  const videoInputId = useId();
  const thumbnailInputId = useId();
  const videoInputRef = useRef<HTMLInputElement>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);
  const activeXhrRef = useRef<XMLHttpRequest | null>(null);

  const [videoPreview, setVideoPreview] = useState<{
    key: string;
    nonce: number;
    url: string | null;
    error: string | null;
  } | null>(null);
  const [previewRefreshNonce, setPreviewRefreshNonce] = useState(0);

  const [thumbnailPreview, setThumbnailPreview] = useState<{
    key: string;
    nonce: number;
    url: string | null;
    error: string | null;
  } | null>(null);

  const videoMatches =
    Boolean(videoKey) &&
    videoPreview?.key === videoKey &&
    videoPreview?.nonce === previewRefreshNonce;
  const videoViewUrl = videoMatches ? (videoPreview?.url ?? null) : null;
  const videoPreviewError = videoMatches ? (videoPreview?.error ?? null) : null;
  const videoPreviewLoading = Boolean(videoKey) && !videoMatches;

  const thumbnailMatches =
    Boolean(thumbnailKey) &&
    thumbnailPreview?.key === thumbnailKey &&
    thumbnailPreview?.nonce === previewRefreshNonce;
  const thumbnailViewUrl = thumbnailMatches
    ? (thumbnailPreview?.url ?? null)
    : null;
  const thumbnailPreviewError = thumbnailMatches
    ? (thumbnailPreview?.error ?? null)
    : null;

  const [uploadProgress, setUploadProgress] =
    useState<UploadProgressState | null>(null);
  const [isRemoving, setIsRemoving] = useState<"video" | "thumbnail" | null>(
    null,
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    return () => {
      activeXhrRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!videoKey) return;

    const controller = new AbortController();
    const targetKey = videoKey;
    const targetNonce = previewRefreshNonce;

    requestPresignedViewUrl(targetKey, controller.signal)
      .then((url) => {
        if (controller.signal.aborted) return;
        setVideoPreview({
          key: targetKey,
          nonce: targetNonce,
          url,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setVideoPreview({
          key: targetKey,
          nonce: targetNonce,
          url: null,
          error:
            error instanceof Error
              ? error.message
              : "Could not load video preview.",
        });
      });

    return () => controller.abort();
  }, [videoKey, previewRefreshNonce]);

  useEffect(() => {
    if (!thumbnailKey) return;

    const controller = new AbortController();
    const targetKey = thumbnailKey;
    const targetNonce = previewRefreshNonce;

    requestPresignedViewUrl(targetKey, controller.signal)
      .then((url) => {
        if (controller.signal.aborted) return;
        setThumbnailPreview({
          key: targetKey,
          nonce: targetNonce,
          url,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setThumbnailPreview({
          key: targetKey,
          nonce: targetNonce,
          url: null,
          error:
            error instanceof Error
              ? error.message
              : "Could not load thumbnail preview.",
        });
      });

    return () => controller.abort();
  }, [thumbnailKey, previewRefreshNonce]);

  const uploadFile = useCallback(
    async (file: File, kind: "video" | "thumbnail") => {
      setUploadError(null);

      const contentType = resolveMimeType(file, kind);
      if (!contentType) {
        setUploadError(
          kind === "video"
            ? "Unsupported video format. Upload an MP4 (video/mp4) or MOV (video/quicktime) file."
            : "Unsupported thumbnail format. Upload a JPEG, PNG, or WebP image.",
        );
        return;
      }

      const maxBytes =
        kind === "video" ? MAX_VIDEO_SIZE_BYTES : MAX_THUMBNAIL_SIZE_BYTES;
      if (file.size <= 0 || file.size > maxBytes) {
        setUploadError(
          kind === "video"
            ? "Video file must be larger than 0 bytes and at most 500 MB."
            : "Thumbnail image must be larger than 0 bytes and at most 10 MB.",
        );
        return;
      }

      setUploadProgress({
        kind,
        loaded: 0,
        total: file.size,
        percent: 0,
        fileName: file.name,
      });

      const durationPromise =
        kind === "video" ? readVideoDuration(file) : Promise.resolve(null);

      try {
        const presignResponse = await fetch("/api/media/presign-upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contentId,
            kind,
            contentType,
            fileSizeBytes: file.size,
          }),
        });

        const presignPayload = (await presignResponse.json().catch(() => null)) as {
          uploadUrl?: string;
          objectKey?: string;
          error?: string;
        } | null;

        if (
          !presignResponse.ok ||
          !presignPayload?.uploadUrl ||
          !presignPayload?.objectKey
        ) {
          throw new Error(
            presignPayload?.error ??
              "Failed to prepare direct Cloudflare R2 upload URL.",
          );
        }

        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          activeXhrRef.current = xhr;

          xhr.open("PUT", presignPayload.uploadUrl as string);
          xhr.setRequestHeader("Content-Type", contentType);

          xhr.upload.onprogress = (event) => {
            const total = event.lengthComputable ? event.total : file.size;
            const loaded = event.loaded;
            const percent =
              total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;

            setUploadProgress({
              kind,
              loaded,
              total,
              percent,
              fileName: file.name,
            });
          };

          xhr.onload = () => {
            activeXhrRef.current = null;
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve();
            } else {
              reject(
                new Error(
                  `Direct R2 upload failed with HTTP ${xhr.status}. Verify bucket CORS rules allow PUT from this origin.`,
                ),
              );
            }
          };

          xhr.onerror = () => {
            activeXhrRef.current = null;
            reject(
              new Error(
                "Upload to Cloudflare R2 failed due to a network or CORS error.",
              ),
            );
          };

          xhr.onabort = () => {
            activeXhrRef.current = null;
            reject(new Error("Upload cancelled."));
          };

          xhr.send(file);
        });

        const durationSec = await durationPromise;

        const patchBody =
          kind === "video"
            ? {
                video_key: presignPayload.objectKey,
                video_size_bytes: file.size,
                video_duration_sec: durationSec,
              }
            : {
                thumbnail_key: presignPayload.objectKey,
              };

        const patchResponse = await fetch(`/api/content/${contentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patchBody),
        });

        const patchPayload = (await patchResponse.json().catch(() => null)) as {
          item?: ContentItemWithPlatforms;
          error?: string;
        } | null;

        if (!patchResponse.ok || !patchPayload?.item) {
          throw new Error(
            patchPayload?.error ??
              "File uploaded to R2, but saving the media reference failed.",
          );
        }

        onItemUpdated(patchPayload.item);
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Upload failed.";
        if (message !== "Upload cancelled.") {
          setUploadError(message);
        }
      } finally {
        setUploadProgress(null);
      }
    },
    [contentId, onItemUpdated],
  );

  function handleFileInputChange(
    event: ChangeEvent<HTMLInputElement>,
    kind: "video" | "thumbnail",
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void uploadFile(file, kind);
  }

  function handleVideoDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragOver(false);
    if (uploadProgress) return;
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    void uploadFile(file, "video");
  }

  async function handleRemove(kind: "video" | "thumbnail") {
    setUploadError(null);
    setIsRemoving(kind);

    try {
      const body =
        kind === "video"
          ? {
              video_key: null,
              video_duration_sec: null,
              video_size_bytes: null,
            }
          : {
              thumbnail_key: null,
            };

      const response = await fetch(`/api/content/${contentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const payload = (await response.json().catch(() => null)) as {
        item?: ContentItemWithPlatforms;
        error?: string;
      } | null;

      if (!response.ok || !payload?.item) {
        setUploadError(
          payload?.error ?? `Failed to remove ${kind} reference.`,
        );
        return;
      }

      onItemUpdated(payload.item);
    } catch {
      setUploadError(`Network error while removing ${kind}.`);
    } finally {
      setIsRemoving(null);
    }
  }

  const isUploading = uploadProgress !== null;

  return (
    <Card surface="card" padding="lg">
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>Vertical Media</CardTitle>
          <CardDescription>
            Direct upload to Cloudflare R2 (9:16 MP4 or MOV up to 500 MB).
          </CardDescription>
        </div>
        {videoKey ? (
          <div className="flex flex-col items-end font-mono text-xs text-text-secondary tabular-nums shrink-0">
            <span>{formatDuration(videoDurationSec)}</span>
            <span className="text-text-muted">
              {formatMegabytes(videoSizeBytes)}
            </span>
          </div>
        ) : null}
      </CardHeader>

      {uploadError ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-[8px] border border-status-failed-border border-l-[3px] border-l-status-failed-icon bg-status-failed-bg px-3.5 py-2.5 text-sm text-status-failed-fg"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-status-failed-icon"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{uploadError}</span>
        </div>
      ) : null}

      <div className="mt-4">
        <label htmlFor={videoInputId} className="sr-only">
          Select vertical video file (MP4 or MOV)
        </label>
        <input
          id={videoInputId}
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/quicktime,.mp4,.mov"
          onChange={(event) => handleFileInputChange(event, "video")}
          disabled={isUploading}
          className="sr-only"
        />

        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!isUploading) setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleVideoDrop}
          className={[
            "relative mx-auto w-full max-w-[260px] aspect-[9/16] max-h-[462px] rounded-[10px] border bg-media-matte overflow-hidden flex items-center justify-center transition-colors duration-150 ease-out",
            isDragOver ? "border-accent" : "border-border-subtle",
          ].join(" ")}
        >
          {videoKey ? (
            videoPreviewLoading ? (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col items-center gap-2 px-5 text-center"
              >
                <Film
                  className="h-6 w-6 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <p className="text-xs text-text-secondary">
                  Loading video preview...
                </p>
              </div>
            ) : videoPreviewError ? (
              <div
                role="alert"
                className="flex flex-col items-center gap-3 px-5 text-center"
              >
                <AlertCircle
                  className="h-6 w-6 text-status-failed-icon"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <p className="text-xs leading-[1.5] text-status-failed-fg">
                  {videoPreviewError}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setPreviewRefreshNonce((n) => n + 1)}
                >
                  <RefreshCw
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Reload Preview</span>
                </Button>
              </div>
            ) : videoViewUrl ? (
              <video
                key={videoViewUrl}
                src={videoViewUrl}
                poster={thumbnailViewUrl ?? undefined}
                controls
                playsInline
                preload="metadata"
                className="h-full w-full object-contain bg-media-matte"
              />
            ) : null
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 px-5 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-border-subtle bg-surface">
                <Film
                  className="h-5 w-5 text-text-secondary"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-text-primary">
                  9:16 Video Frame
                </p>
                <p className="text-xs leading-[1.5] text-text-muted">
                  Drop an MP4 or MOV clip here, or choose a file below.
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={isUploading}
                onClick={() => videoInputRef.current?.click()}
              >
                <Upload
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Select Video</span>
              </Button>
            </div>
          )}
        </div>

        {uploadProgress && uploadProgress.kind === "video" ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 rounded-[8px] border border-border-subtle bg-canvas p-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-text-primary">
                Uploading {uploadProgress.fileName}
              </span>
              <span className="font-mono text-text-secondary tabular-nums shrink-0">
                {uploadProgress.percent}%
              </span>
            </div>
            <div
              className="mt-2 h-2 w-full overflow-hidden rounded-[4px] bg-elevated"
              role="progressbar"
              aria-valuenow={uploadProgress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Video upload progress"
            >
              <div
                className="h-full bg-accent transition-[width] duration-150 ease-out"
                style={{ width: `${uploadProgress.percent}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-text-muted tabular-nums">
                {formatMegabytes(uploadProgress.loaded)} /{" "}
                {formatMegabytes(uploadProgress.total)}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => activeXhrRef.current?.abort()}
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Cancel</span>
              </Button>
            </div>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={isUploading || isRemoving !== null}
            onClick={() => videoInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{videoKey ? "Replace Video" : "Upload Video"}</span>
          </Button>
          {videoKey ? (
            <Button
              size="sm"
              variant="destructive"
              loading={isRemoving === "video"}
              disabled={isUploading || isRemoving !== null}
              onClick={() => void handleRemove("video")}
            >
              <Trash2
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Remove</span>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="mt-5 border-t border-border-subtle pt-4">
        <label htmlFor={thumbnailInputId} className="sr-only">
          Select cover thumbnail image (JPEG, PNG, or WebP)
        </label>
        <input
          id={thumbnailInputId}
          ref={thumbnailInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={(event) => handleFileInputChange(event, "thumbnail")}
          disabled={isUploading}
          className="sr-only"
        />

        <div className="flex items-center gap-3.5">
          <div className="h-24 w-[54px] shrink-0 overflow-hidden rounded-[8px] border border-border-subtle bg-media-matte flex items-center justify-center">
            {thumbnailViewUrl ? (
              // Presigned R2 URLs are dynamic short-lived signed endpoints.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumbnailViewUrl}
                alt="Video cover thumbnail preview"
                width={54}
                height={96}
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon
                className="h-4 w-4 text-text-muted"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="text-xs font-medium text-text-primary">
                Cover Thumbnail
              </p>
              <p className="text-xs text-text-muted">
                Optional 9:16 JPG, PNG, or WebP (max 10 MB).
              </p>
              {thumbnailPreviewError ? (
                <p role="alert" className="mt-1 text-xs text-status-failed-fg">
                  {thumbnailPreviewError}
                </p>
              ) : null}
            </div>

            {uploadProgress && uploadProgress.kind === "thumbnail" ? (
              <div role="status" aria-live="polite" className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-text-secondary">
                  <span className="truncate font-sans text-text-primary">
                    Uploading thumbnail...
                  </span>
                  <span>{uploadProgress.percent}%</span>
                </div>
                <div
                  className="h-1.5 w-full overflow-hidden rounded-[4px] bg-elevated"
                  role="progressbar"
                  aria-valuenow={uploadProgress.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Thumbnail upload progress"
                >
                  <div
                    className="h-full bg-accent transition-[width] duration-150 ease-out"
                    style={{ width: `${uploadProgress.percent}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isUploading || isRemoving !== null}
                  onClick={() => thumbnailInputRef.current?.click()}
                >
                  <Upload
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    {thumbnailKey ? "Replace Thumbnail" : "Upload Thumbnail"}
                  </span>
                </Button>
                {thumbnailKey ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={isRemoving === "thumbnail"}
                    disabled={isUploading || isRemoving !== null}
                    onClick={() => void handleRemove("thumbnail")}
                  >
                    <Trash2
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>Remove</span>
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
