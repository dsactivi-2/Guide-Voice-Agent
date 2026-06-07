export function makeProjectInput() {
  return {
    name: "Project Alpha",
    defaultMarket: "DE" as const
  };
}

export function makeCampaignInput() {
  return {
    name: "Close DE Q1",
    flowType: "b2b_closing" as const
  };
}
