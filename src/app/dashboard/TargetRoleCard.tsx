import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import StatusChip from "@/components/StatusChip";
import { brand } from "@/theme-tokens";
import type { RequirementSourceTag } from "@/lib/target-roles/presentation";

/**
 * A collapsed target-role card for the Career Profile: title + saved date +
 * requirement count + the distinct source badges. It no longer lists each
 * requirement inline (card 44); the whole card links to the role overview.
 */
export default function TargetRoleCard({
  roleId,
  title,
  createdAt,
  requirementCount,
  sourceTags,
}: {
  roleId: string;
  title: string;
  createdAt: string;
  requirementCount: number;
  sourceTags: RequirementSourceTag[];
}) {
  const created = new Date(createdAt).toLocaleDateString();
  return (
    <Card
      variant="outlined"
      sx={{ borderLeft: `4px solid ${brand.tag.blue.fg}` }}
    >
      <CardActionArea
        href={`/dashboard/target-roles/${roleId}`}
        aria-label={`View target role: ${title}`}
      >
        <CardContent>
          <Typography variant="subtitle1" component="h3">
            {title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Saved {created} · {requirementCount} requirement
            {requirementCount === 1 ? "" : "s"}
          </Typography>
          {sourceTags.length > 0 ? (
            <Stack
              direction="row"
              spacing={1}
              sx={{ mt: 1, flexWrap: "wrap", gap: 1 }}
            >
              {sourceTags.map((tag) => (
                <StatusChip key={tag.label} label={tag.label} tone={tag.tone} />
              ))}
            </Stack>
          ) : null}
        </CardContent>
      </CardActionArea>
    </Card>
  );
}
