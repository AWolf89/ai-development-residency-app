import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import StatusChip from "@/components/StatusChip";
import type { TargetRoleQuickItem } from "@/lib/target-roles/quick-list";

/** The add-role entry point, reused for the empty state and the "+ Add role" affordance. */
const ADD_ROLE_HREF = "/dashboard/target-roles/new";

/**
 * Region 6 of the single-page Career Profile dashboard (ADR-0032 mockup parity, build order 49):
 * the "Your target roles" quick-list. A semantic list of the user's target roles — each with its
 * provenance badges and requirement count, linking to the role's overview — plus an "+ Add role"
 * affordance so a role can be added without leaving the page (AC1/AC2). With no roles, an honest
 * empty state with a next step (AC3). Display-only Server Component; links pass `href` so the
 * theme's LinkBehaviour wires Next navigation (never component={NextLink} from an RSC).
 */
export default function TargetRolesQuickList({
  roles,
}: {
  roles: TargetRoleQuickItem[];
}) {
  if (roles.length === 0) {
    return (
      <Card variant="outlined" sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary" gutterBottom>
          No target roles yet. Add one by pasting a job description to see which
          requirements your evidence can support.
        </Typography>
        <Button href={ADD_ROLE_HREF} variant="contained" size="small">
          Add your first target role
        </Button>
      </Card>
    );
  }

  return (
    <Stack spacing={1.5}>
      <Stack component="ul" spacing={1} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {roles.map((role) => (
          <Box component="li" key={role.id}>
            <Card variant="outlined" sx={{ p: 1.5 }}>
              <Stack
                direction="row"
                spacing={1.5}
                sx={{ alignItems: "center", justifyContent: "space-between" }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Link href={role.href} variant="subtitle2" underline="hover">
                    {role.title}
                  </Link>
                  {role.sourceTags.length > 0 ? (
                    <Stack
                      direction="row"
                      sx={{ mt: 0.5, flexWrap: "wrap", gap: 0.5 }}
                    >
                      {role.sourceTags.map((tag) => (
                        <StatusChip
                          key={tag.label}
                          label={tag.label}
                          tone={tag.tone}
                        />
                      ))}
                    </Stack>
                  ) : null}
                </Box>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ flexShrink: 0 }}
                >
                  {role.requirementCount} req
                  {role.requirementCount === 1 ? "" : "s"}
                </Typography>
              </Stack>
            </Card>
          </Box>
        ))}
      </Stack>
      <Box>
        <Button href={ADD_ROLE_HREF} variant="text" size="small">
          + Add role
        </Button>
      </Box>
    </Stack>
  );
}
