import { logger, webhook, webhooks } from "@trigger.dev/sdk";

type VapiEvent = { message: { type: string } };

export const vapi = webhooks.endpoint.define({ id: "vapi", source: webhooks.vapi<VapiEvent>() });

export const onCallEnd = webhook({
  id: "vapi-end-of-call",
  endpoint: vapi,
  filter: "event.message.type == 'end-of-call-report'",
  onEvent: async ({ event }) => {
    logger.info("end-of-call-report", { event });
  },
});
