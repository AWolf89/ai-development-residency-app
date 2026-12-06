"use client";

import { useActionState, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import InputLabel from "@mui/material/InputLabel";
import Link from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { saveDecisionRecordAction } from "@/lib/decision-records/actions";
import {
  collectDecisionRecordErrors,
  DECISION_SOURCES,
  type DecisionSource,
  type RequiredField,
} from "@/lib/decision-records/validation";
import type { UserFile } from "@/lib/decision-records/queries";
import { CLAIM_CATEGORIES, type ClaimCategory } from "@/lib/claims/types";
import { categoryLabel } from "@/lib/claims/presentation";
import {
  CONTRIBUTIONS,
  contributionLabel,
  type Contribution,
} from "@/lib/provenance/types";
import ProjectPicker, { type ProjectOption } from "@/components/ProjectPicker";

export type DecisionRecordFormValues = {
  recordId?: string;
  title: string;
  situation: string;
  cue: string;
  decision: string;
  why: string;
  outcome: string;
  source: DecisionSource | "";
  category: ClaimCategory | "";
  isMetric: boolean;
  contribution: Contribution | "";
  attributionNote: string;
  fileId: string;
  location: string;
  projectId: string;
};

type DecisionRecordFormProps = {
  files: UserFile[];
  projects: ProjectOption[];
  initialValues?: Partial<DecisionRecordFormValues>;
};

const SOURCE_LABELS: Record<DecisionSource, string> = {
  artifact: "From an uploaded artifact",
  self_reported: "Self-reported",
};

// Stable DOM ids for each required field's control and its helper/error text, so
// errors can be tied to fields (aria-describedby) and the summary can link/focus
// each one (WCAG 3.3.1 / 3.3.3).
const FIELD_IDS: Record<RequiredField, string> = {
  title: "dr-title",
  situation: "dr-situation",
  decision: "dr-decision",
  outcome: "dr-outcome",
  source: "dr-source",
};
const helperId = (field: RequiredField) => `${FIELD_IDS[field]}-helper`;

// Short, human names used in the error-summary links.
const FIELD_LABELS: Record<RequiredField, string> = {
  title: "Title",
  situation: "Situation",
  decision: "Decision",
  outcome: "Outcome",
  source: "Source",
};

const EMPTY: DecisionRecordFormValues = {
  title: "",
  situation: "",
  cue: "",
  decision: "",
  why: "",
  outcome: "",
  source: "",
  category: "",
  isMetric: false,
  contribution: "",
  attributionNote: "",
  fileId: "",
  location: "",
  projectId: "",
};

export default function DecisionRecordForm({
  files,
  projects,
  initialValues,
}: DecisionRecordFormProps) {
  const [values, setValues] = useState<DecisionRecordFormValues>({
    ...EMPTY,
    ...initialValues,
  });
  // One idempotency key per form instance (PenTest F-04). Stable across retries
  // of the same submit (double-click, network retry); a fresh form mount — the
  // only way to start another save, since a success replaces this form — gets a
  // new one. Lazy init so it is generated once, on the client.
  const [requestId] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : ""
  );
  const [step, setStep] = useState<"fill" | "review">("fill");
  const [fieldErrors, setFieldErrors] = useState<
    Array<{ field: RequiredField; message: string }>
  >([]);
  const [state, formAction, pending] = useActionState(
    saveDecisionRecordAction,
    undefined
  );
  const summaryRef = useRef<HTMLDivElement>(null);

  // Message for a given required field, or undefined when it currently passes.
  const errorFor = (field: RequiredField) =>
    fieldErrors.find((e) => e.field === field)?.message;

  const set =
    (key: keyof DecisionRecordFormValues) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [key]: event.target.value }));

  // Reuse the tested pure collector so the client prompt and the server check
  // use the same rules; the server re-validates on submit regardless. Collect
  // ALL invalid required fields at once (WCAG 3.3.1) rather than failing fast.
  function goToReview() {
    const errors = collectDecisionRecordErrors({
      title: values.title,
      situation: values.situation,
      cue: values.cue,
      decision: values.decision,
      why: values.why,
      outcome: values.outcome,
      source: values.source,
      category: values.category,
      isMetric: values.isMetric,
      contribution: values.contribution,
      attributionNote: values.attributionNote,
    });
    if (errors.length > 0) {
      setFieldErrors(errors);
      // Move focus to the summary so screen-reader users hear the whole list.
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setFieldErrors([]);
    setStep("review");
  }

  // Focus a field from its summary link (works for text inputs and the Select).
  const focusField = (field: RequiredField) => (event: React.MouseEvent) => {
    event.preventDefault();
    document.getElementById(FIELD_IDS[field])?.focus();
  };

  if (state?.notice) {
    return (
      <Stack spacing={2}>
        <Alert severity="success" role="status">
          {state.notice} Your record is saved to your profile.
        </Alert>
        <Link href="/dashboard">Back to your records</Link>
      </Stack>
    );
  }

  const reviewRows: Array<{ label: string; value: string }> = [
    { label: "Title", value: values.title },
    { label: "Situation", value: values.situation },
    { label: "Cue", value: values.cue || "—" },
    { label: "Decision", value: values.decision },
    { label: "Why", value: values.why || "—" },
    { label: "Outcome", value: values.outcome },
    {
      label: "Source",
      value: values.source ? SOURCE_LABELS[values.source] : "—",
    },
    {
      label: "Facet",
      value: values.category ? categoryLabel(values.category) : "Unfiled",
    },
    {
      label: "Self-reported metric",
      value: values.isMetric ? "Yes" : "No",
    },
    {
      label: "Attribution",
      value: contributionLabel(values.contribution || null),
    },
    {
      label: "Attribution note",
      value: values.attributionNote || "—",
    },
    {
      label: "Supporting artifact",
      value: files.find((f) => f.id === values.fileId)?.file_name ?? "None",
    },
    {
      label: "Supporting passage",
      value: values.location || "—",
    },
    {
      label: "Project",
      value: projects.find((p) => p.id === values.projectId)?.name ?? "None",
    },
  ];

  return (
    <Box component="form" action={formAction}>
      {/* Carry every value with the submit, including while showing the review. */}
      {/* Idempotency key (PenTest F-04): dedupes an at-least-once resubmit. */}
      <input type="hidden" name="request_id" value={requestId} />
      {values.recordId ? (
        <input type="hidden" name="record_id" value={values.recordId} />
      ) : null}
      <input type="hidden" name="title" value={values.title} />
      <input type="hidden" name="situation" value={values.situation} />
      <input type="hidden" name="cue" value={values.cue} />
      <input type="hidden" name="decision" value={values.decision} />
      <input type="hidden" name="why" value={values.why} />
      <input type="hidden" name="outcome" value={values.outcome} />
      <input type="hidden" name="source" value={values.source} />
      <input type="hidden" name="category" value={values.category} />
      <input type="hidden" name="is_metric" value={String(values.isMetric)} />
      <input type="hidden" name="contribution" value={values.contribution} />
      <input
        type="hidden"
        name="attribution_note"
        value={values.attributionNote}
      />
      <input type="hidden" name="file_id" value={values.fileId} />
      <input type="hidden" name="location" value={values.location} />
      <input type="hidden" name="project_id" value={values.projectId} />

      {state?.error ? (
        <Alert severity="error" role="alert" sx={{ mb: 2 }}>
          {state.error}
        </Alert>
      ) : null}

      {step === "fill" ? (
        <Stack spacing={2}>
          {fieldErrors.length > 0 ? (
            <Alert
              severity="error"
              role="alert"
              tabIndex={-1}
              ref={summaryRef}
              aria-labelledby="dr-error-summary-heading"
            >
              <Typography
                id="dr-error-summary-heading"
                component="h3"
                variant="subtitle2"
                sx={{ fontWeight: 700 }}
              >
                {fieldErrors.length === 1
                  ? "There is 1 problem to fix:"
                  : `There are ${fieldErrors.length} problems to fix:`}
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                {fieldErrors.map((e) => (
                  <li key={e.field}>
                    <Link
                      href={`#${FIELD_IDS[e.field]}`}
                      onClick={focusField(e.field)}
                    >
                      {FIELD_LABELS[e.field]}: {e.message}
                    </Link>
                  </li>
                ))}
              </Box>
            </Alert>
          ) : null}

          <TextField
            id={FIELD_IDS.title}
            label="Title"
            value={values.title}
            onChange={set("title")}
            required
            fullWidth
            error={Boolean(errorFor("title"))}
            helperText={errorFor("title")}
            slotProps={{
              htmlInput: {
                "aria-invalid": Boolean(errorFor("title")),
                "aria-describedby": errorFor("title")
                  ? helperId("title")
                  : undefined,
              },
              formHelperText: { id: helperId("title") },
            }}
          />
          <TextField
            id={FIELD_IDS.situation}
            label="Situation"
            value={values.situation}
            onChange={set("situation")}
            required
            fullWidth
            multiline
            minRows={2}
            error={Boolean(errorFor("situation"))}
            helperText={
              errorFor("situation") ?? "The context the decision was made in."
            }
            slotProps={{
              htmlInput: {
                "aria-invalid": Boolean(errorFor("situation")),
                "aria-describedby": helperId("situation"),
              },
              formHelperText: { id: helperId("situation") },
            }}
          />
          <TextField
            label="Cue"
            value={values.cue}
            onChange={set("cue")}
            fullWidth
            multiline
            minRows={2}
            helperText="What you noticed that prompted the decision. Optional, recommended."
          />
          <TextField
            id={FIELD_IDS.decision}
            label="Decision"
            value={values.decision}
            onChange={set("decision")}
            required
            fullWidth
            multiline
            minRows={2}
            error={Boolean(errorFor("decision"))}
            helperText={errorFor("decision") ?? "The decision you made."}
            slotProps={{
              htmlInput: {
                "aria-invalid": Boolean(errorFor("decision")),
                "aria-describedby": helperId("decision"),
              },
              formHelperText: { id: helperId("decision") },
            }}
          />
          <TextField
            label="Why"
            value={values.why}
            onChange={set("why")}
            fullWidth
            multiline
            minRows={2}
            helperText="Your reasoning. Optional, recommended."
          />
          <TextField
            id={FIELD_IDS.outcome}
            label="Outcome"
            value={values.outcome}
            onChange={set("outcome")}
            required
            fullWidth
            multiline
            minRows={2}
            error={Boolean(errorFor("outcome"))}
            helperText={
              errorFor("outcome") ?? "What resulted from the decision."
            }
            slotProps={{
              htmlInput: {
                "aria-invalid": Boolean(errorFor("outcome")),
                "aria-describedby": helperId("outcome"),
              },
              formHelperText: { id: helperId("outcome") },
            }}
          />

          <FormControl fullWidth required error={Boolean(errorFor("source"))}>
            <InputLabel id="dr-source-label">Source</InputLabel>
            <Select
              labelId="dr-source-label"
              label="Source"
              value={values.source}
              onChange={(e) =>
                setValues((v) => ({
                  ...v,
                  source: e.target.value as DecisionSource,
                }))
              }
              SelectDisplayProps={{ id: FIELD_IDS.source }}
              aria-invalid={Boolean(errorFor("source"))}
              aria-describedby={
                errorFor("source") ? helperId("source") : undefined
              }
            >
              {DECISION_SOURCES.map((s) => (
                <MenuItem key={s} value={s}>
                  {SOURCE_LABELS[s]}
                </MenuItem>
              ))}
            </Select>
            {errorFor("source") ? (
              <FormHelperText id={helperId("source")}>
                {errorFor("source")}
              </FormHelperText>
            ) : null}
          </FormControl>

          <FormControl fullWidth>
            <InputLabel id="dr-category-label">Facet (optional)</InputLabel>
            <Select
              labelId="dr-category-label"
              label="Facet (optional)"
              value={values.category}
              onChange={(e) =>
                setValues((v) => ({
                  ...v,
                  category: e.target.value as ClaimCategory | "",
                }))
              }
            >
              <MenuItem value="">
                <em>Unfiled</em>
              </MenuItem>
              {CLAIM_CATEGORIES.map((c) => (
                <MenuItem key={c} value={c}>
                  {categoryLabel(c)}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControlLabel
            control={
              <Checkbox
                checked={values.isMetric}
                onChange={(e) =>
                  setValues((v) => ({ ...v, isMetric: e.target.checked }))
                }
              />
            }
            label="This claim is a self-reported metric (a number with no supporting file)"
          />

          <FormControl fullWidth>
            <InputLabel id="dr-contribution-label">
              Attribution (optional)
            </InputLabel>
            <Select
              labelId="dr-contribution-label"
              label="Attribution (optional)"
              value={values.contribution}
              onChange={(e) =>
                setValues((v) => ({
                  ...v,
                  contribution: e.target.value as Contribution | "",
                }))
              }
            >
              <MenuItem value="">
                <em>Unspecified</em>
              </MenuItem>
              {CONTRIBUTIONS.map((c) => (
                <MenuItem key={c} value={c}>
                  {contributionLabel(c)}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            label="Attribution note (optional)"
            value={values.attributionNote}
            onChange={set("attributionNote")}
            fullWidth
            helperText="Who did what, e.g. “I owned the schema; the team built the UI.”"
          />

          <FormControl fullWidth>
            <InputLabel id="dr-file-label">
              Supporting artifact (optional)
            </InputLabel>
            <Select
              labelId="dr-file-label"
              label="Supporting artifact (optional)"
              value={values.fileId}
              onChange={(e) =>
                setValues((v) => ({ ...v, fileId: e.target.value }))
              }
            >
              <MenuItem value="">
                <em>None</em>
              </MenuItem>
              {files.map((f) => (
                <MenuItem key={f.id} value={f.id}>
                  {f.file_name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            label="Supporting passage / location (optional)"
            value={values.location}
            onChange={set("location")}
            fullWidth
            helperText="Where in the artifact this is backed, e.g. “p. 3, Results” or a quoted line."
          />

          <ProjectPicker
            label="Project (optional)"
            projects={projects}
            value={values.projectId}
            onChange={(projectId) => setValues((v) => ({ ...v, projectId }))}
          />

          <Button
            type="button"
            variant="contained"
            onClick={goToReview}
            sx={{ alignSelf: "flex-start" }}
          >
            Review
          </Button>
        </Stack>
      ) : (
        <Stack spacing={2}>
          <Typography variant="h6" component="h3">
            Review before saving
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Nothing is saved until you confirm.
          </Typography>

          <Box
            component="dl"
            sx={{
              display: "grid",
              gridTemplateColumns: "auto 1fr",
              gap: 1,
              m: 0,
            }}
          >
            {reviewRows.map((row) => (
              <Box key={row.label} sx={{ display: "contents" }}>
                <Typography component="dt" sx={{ fontWeight: 600 }}>
                  {row.label}
                </Typography>
                <Typography
                  component="dd"
                  sx={{ m: 0, whiteSpace: "pre-wrap" }}
                >
                  {row.value}
                </Typography>
              </Box>
            ))}
          </Box>

          <Stack direction="row" spacing={2}>
            <Button
              type="button"
              variant="outlined"
              onClick={() => setStep("fill")}
              disabled={pending}
            >
              Back to edit
            </Button>
            <Button type="submit" variant="contained" disabled={pending}>
              {pending ? "Saving…" : "Confirm & save"}
            </Button>
          </Stack>
        </Stack>
      )}
    </Box>
  );
}
