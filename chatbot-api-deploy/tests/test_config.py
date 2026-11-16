import pytest

from chatbot_api_deploy.config import ConfigError, format_config_error, load_config


def test_accepts_a_complete_config():
    config = {"chatModel": "qwen3:4b-instruct", "gpu": "T4", "scaledownWindowMinutes": 10}
    assert load_config(config) == config


def test_reports_every_problem_at_once():
    with pytest.raises(ConfigError) as error:
        load_config({"gpu": "", "scaledownWindowMinutes": "10", "model": "x"})
    assert error.value.problems == [
        'config.json: khóa lạ "model"',
        'config.json: thiếu "chatModel"',
        'config.json: "gpu" phải là chuỗi không rỗng',
        'config.json: "scaledownWindowMinutes" phải là số nguyên > 0',
    ]


def test_missing_file_is_a_config_error():
    with pytest.raises(ConfigError, match="không tìm thấy"):
        load_config(None)


def test_error_box_is_aligned():
    lines = format_config_error("KHÔNG DEPLOY ĐƯỢC", ['config.json: thiếu "gpu"'], "Sửa rồi chạy lại.", color=False).split("\n")
    assert lines[0].startswith("┏") and lines[-1].startswith("┗")
    assert len({len(line) for line in lines}) == 1


def test_env_var_overrides_a_key_named_after_it():
    config = {"chatModel": "qwen3:4b-instruct", "gpu": "T4", "scaledownWindowMinutes": 10}
    env = {"CHAT_MODEL": "qwen3:8b", "SCALEDOWN_WINDOW_MINUTES": "5", "UNRELATED": "x"}
    assert load_config(config, env=env) == {"chatModel": "qwen3:8b", "gpu": "T4", "scaledownWindowMinutes": 5}
    with pytest.raises(ConfigError, match="scaledownWindowMinutes"):
        load_config(config, env={"SCALEDOWN_WINDOW_MINUTES": "ít"})
