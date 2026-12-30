import type { IntegrationEventView } from "@shared/integrations";
import { seatTool } from "../axi/appToolWords";
import type { IntegrationEventSpec } from "./binding";
import type { IntegrationRow } from "./connectionNames";
import type { IntegrationListen } from "./serviceTypes";

/** An event as Settings reads it. */
export function eventView(spec: IntegrationEventSpec): IntegrationEventView {
  return {
    name: spec.name,
    label: spec.label,
    every: spec.every,
    ...(spec.filters
      ? {
          filters: spec.filters.map((field) => ({
            name: field.name,
            label: field.label,
            ...(field.defaultValue !== undefined ? { defaultValue: field.defaultValue } : {}),
          })),
        }
      : {}),
  };
}

/** An event as the integrations tool shows it, with how a rule listens to it. */
export function eventShown(id: string, spec: IntegrationEventSpec): Record<string, unknown> {
  return {
    name: spec.name,
    label: spec.label,
    description: spec.description,
    ...(spec.filters ? { filters: spec.filters } : {}),
    // i18n-exempt: served only to the model, in the integrations tool's list
    looks: spec.every === 1 ? "every minute" : `every ${spec.every} minutes`,
    // i18n-exempt: served only to the model, in the integrations tool's list
    listen: `${seatTool("schedule_prompt")} on_event "${id}/${spec.name}": it runs as new ones arrive, their summaries at {{events}} in its prompt or after it`,
  };
}

/** An event as a rule's save and its looks read it, on the connection that declares it. */
export function eventListen(
  row: IntegrationRow,
  spec: IntegrationEventSpec,
  held: Pick<IntegrationListen, "name" | "useOn"> &
    Pick<NonNullable<IntegrationListen["watch"]>, "consent">,
): IntegrationListen {
  const { name, consent, ...useOn } = held;
  return {
    integration: row.connection.id,
    connection: row.ref,
    name,
    event: spec.name,
    label: spec.label,
    kind: row.binding.kind,
    every: spec.every,
    ...(spec.shared ? { shared: true } : {}),
    ...(spec.filters ? { filters: [...spec.filters] } : {}),
    ...(spec.checkFilter ? { checkFilter: spec.checkFilter } : {}),
    ...(spec.atOnce ? { atOnce: true } : {}),
    ...(row.settings.paused ? { paused: true } : {}),
    ...useOn,
    ...(spec.watches ? { watch: { signIn: row.connection.forgeSignIn ?? row.ref, consent } } : {}),
  };
}
