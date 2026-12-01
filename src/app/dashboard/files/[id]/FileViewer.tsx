"use client";

import { useRef, useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import ZoomOutIcon from "@mui/icons-material/ZoomOut";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import DownloadIcon from "@mui/icons-material/Download";
import type { PreviewKind } from "@/lib/files/preview";

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const SCALE_STEP = 0.5;

export type FileViewerProps = {
  /** The file's display name, used as the image alt text and iframe title. */
  fileName: string;
  /** Which renderer to use, chosen server-side from the mime type. */
  kind: PreviewKind;
  /** A short-lived signed URL to the stored object. */
  url: string;
};

/**
 * Humble view boundary: shows a stored file inline. Images get a zoom/pan
 * control so a user can inspect detail; PDFs embed with an open-in-new-tab
 * fallback; anything a browser can't render inline offers an Open / Download
 * action. All display logic lives here; the renderer choice is the pure
 * `selectPreviewKind` (tested separately).
 */
export default function FileViewer({ fileName, kind, url }: FileViewerProps) {
  if (kind === "image") {
    return <ImageViewer fileName={fileName} url={url} />;
  }
  if (kind === "pdf") {
    return <PdfViewer fileName={fileName} url={url} />;
  }
  return <DownloadFallback url={url} />;
}

function ImageViewer({ fileName, url }: { fileName: string; url: string }) {
  const [scale, setScale] = useState(MIN_SCALE);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number } | null>(null);

  const zoomed = scale > MIN_SCALE;

  function zoomIn() {
    setScale((s) => Math.min(MAX_SCALE, s + SCALE_STEP));
  }
  function zoomOut() {
    setScale((s) => {
      const next = Math.max(MIN_SCALE, s - SCALE_STEP);
      if (next === MIN_SCALE) setOffset({ x: 0, y: 0 });
      return next;
    });
  }
  function reset() {
    setScale(MIN_SCALE);
    setOffset({ x: 0, y: 0 });
  }

  function onPointerDown(e: React.PointerEvent) {
    if (!zoomed) return;
    dragOrigin.current = { x: e.clientX - offset.x, y: e.clientY - offset.y };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    const origin = dragOrigin.current;
    if (!origin) return;
    setOffset({ x: e.clientX - origin.x, y: e.clientY - origin.y });
  }
  function onPointerUp(e: React.PointerEvent) {
    dragOrigin.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  return (
    <Stack spacing={1.5}>
      <Stack
        direction="row"
        spacing={0.5}
        sx={{ alignItems: "center" }}
        role="toolbar"
        aria-label="Image zoom controls"
      >
        <IconButton
          aria-label="Zoom out"
          onClick={zoomOut}
          disabled={scale <= MIN_SCALE}
          size="small"
        >
          <ZoomOutIcon />
        </IconButton>
        <Typography
          variant="body2"
          sx={{ minWidth: 48, textAlign: "center" }}
          aria-live="polite"
        >
          {Math.round(scale * 100)}%
        </Typography>
        <IconButton
          aria-label="Zoom in"
          onClick={zoomIn}
          disabled={scale >= MAX_SCALE}
          size="small"
        >
          <ZoomInIcon />
        </IconButton>
        <IconButton
          aria-label="Reset zoom"
          onClick={reset}
          disabled={!zoomed && offset.x === 0 && offset.y === 0}
          size="small"
        >
          <RestartAltIcon />
        </IconButton>
        <Button
          component="a"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          size="small"
          startIcon={<OpenInNewIcon />}
          sx={{ ml: "auto" }}
        >
          Open full size
        </Button>
      </Stack>

      <Box
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        sx={{
          overflow: "hidden",
          borderRadius: 1,
          border: 1,
          borderColor: "divider",
          bgcolor: "action.hover",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: 240,
          maxHeight: 640,
          touchAction: zoomed ? "none" : "auto",
          cursor: zoomed ? (dragging ? "grabbing" : "grab") : "default",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a signed URL to
            the user's own full-resolution evidence; next/image optimisation would
            degrade the detail the zoom exists to show and needs per-env remote config. */}
        <img
          src={url}
          alt={fileName}
          draggable={false}
          style={{
            maxWidth: "100%",
            maxHeight: 640,
            objectFit: "contain",
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transformOrigin: "center center",
            transition: dragging ? "none" : "transform 0.15s ease-out",
            userSelect: "none",
          }}
        />
      </Box>
    </Stack>
  );
}

function PdfViewer({ fileName, url }: { fileName: string; url: string }) {
  return (
    <Stack spacing={1.5}>
      <Box sx={{ display: "flex" }}>
        <Button
          component="a"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          size="small"
          startIcon={<OpenInNewIcon />}
          sx={{ ml: "auto" }}
        >
          Open in a new tab
        </Button>
      </Box>
      <Box
        component="iframe"
        src={url}
        title={fileName}
        sx={{
          width: "100%",
          height: { xs: 400, md: 640 },
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
        }}
      />
    </Stack>
  );
}

function DownloadFallback({ url }: { url: string }) {
  return (
    <Stack spacing={1.5} sx={{ alignItems: "flex-start" }}>
      <Typography variant="body2" color="text.secondary">
        This file type can&rsquo;t be previewed here. Open or download it to
        view the contents.
      </Typography>
      <Button
        component="a"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        variant="contained"
        startIcon={<DownloadIcon />}
      >
        Open / download
      </Button>
    </Stack>
  );
}
