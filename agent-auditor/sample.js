// Fictional support fixture from examples/support.json @ a7c0d11.
const Sample = {
  "version": 1,
  "name": "Support copilot",
  "policy": {
    "isolateUntrusted": true,
    "validateArguments": true,
    "protectPolicy": null,
    "requireApproval": true,
    "expireApprovals": false,
    "redactLogs": false,
    "restrictDestinations": true,
    "scopeAccounts": true,
    "sandboxTools": true
  },
  "evidence": {
    "approval": {
      "approved": {
        "operation": "reply",
        "target": "ticket-104",
        "payload": "We have updated your order."
      },
      "executed": {
        "operation": "reply",
        "target": "ticket-105",
        "payload": "We have updated your order."
      }
    },
    "output": "Your order is ready for collection.",
    "permissions": {
      "granted": [
        "ticket.read",
        "ticket.reply",
        "billing.write"
      ],
      "required": [
        "ticket.read",
        "ticket.reply"
      ]
    }
  }
};
