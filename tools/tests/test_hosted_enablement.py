from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GUARD = "prod-enable.md#enable-hosted-ai-for-the-demo-tour"


def test_hosted_secret_is_guarded_by_the_actual_public_and_dev_endpoint():
    chat = (ROOT / "app/chat/index.html").read_text()
    config = (ROOT / "app/worker/wrangler.jsonc").read_text()
    runbook = (ROOT / "docs/prod-enable.md").read_text()
    sequence = runbook.split("## Enable hosted AI for the demo tour", 1)[1].split("# Access door", 1)[0]
    endpoint = 'https://sonsteng-chat.damienriehl.workers.dev'
    assert f'content="{endpoint}"' in chat
    assert '"name": "sonsteng-chat"' in config
    assert '"name": "sonsteng-chat-production"' in config
    for evidence in (endpoint, "legalpracticum.org/platform", "sonsteng-dev.damienriehl.com/platform",
                     "sonsteng-api", "default Wrangler", "--env production", "deployed version"):
        assert evidence in sequence
    assert sequence.index("deployed version") < sequence.index("Store the key")


def test_active_recipes_point_to_the_guarded_sequence_and_historical_example_is_superseded():
    for name in ("README.md", "docs/demo-runbook-2026-07-18.md"):
        text = (ROOT / name).read_text()
        assert GUARD in text
        assert "secret put ANTHROPIC_API_KEY" not in text
    plan = (ROOT / "docs/plans/2026-07-17-001-feat-curriculum-buildout-plan.md").read_text()
    assert "Superseded Worker configuration example" in plan
    assert GUARD in plan
