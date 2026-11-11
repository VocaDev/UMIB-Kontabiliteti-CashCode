from __future__ import annotations

import json
from typing import Any

import pytest
from pydantic import ValidationError

from conftest import answer_dict, find_answer
from kontix_ai.extract import output_schema
from kontix_ai.schema import FORBIDDEN_DECISION_FIELDS, Extraction


def _invoice() -> dict[str, Any]:
    return answer_dict(find_answer("invoice", min_lines=2))


def test_answer_files_match_the_schema() -> None:
    Extraction.model_validate(_invoice())


@pytest.mark.parametrize("field", ["total_net", "total_vat", "total_gross"])
def test_money_as_float_is_rejected(field: str) -> None:
    data = _invoice()
    data[field] = 12.5
    with pytest.raises(ValidationError):
        Extraction.model_validate(data)


def test_money_as_float_in_json_is_rejected() -> None:
    data = _invoice()
    text = json.dumps(data).replace(f'"total_gross": "{data["total_gross"]}"', f'"total_gross": {data["total_gross"]}')
    assert text != json.dumps(data)
    with pytest.raises(ValidationError):
        Extraction.model_validate_json(text)


def test_line_amount_as_float_is_rejected() -> None:
    data = _invoice()
    data["line_items"][0]["unit_price"] = 3.2
    with pytest.raises(ValidationError):
        Extraction.model_validate(data)


def test_nui_as_number_is_rejected() -> None:
    data = _invoice()
    data["supplier_nui"] = 810000011
    with pytest.raises(ValidationError):
        Extraction.model_validate(data)


def test_extra_keys_are_rejected_everywhere() -> None:
    data = _invoice()
    data["account_code"] = "600"
    with pytest.raises(ValidationError):
        Extraction.model_validate(data)
    data = _invoice()
    data["line_items"][0]["vat_code"] = "A"
    with pytest.raises(ValidationError):
        Extraction.model_validate(data)


def test_unknown_document_kind_is_rejected() -> None:
    data = _invoice()
    data["document_kind"] = "bank_statement"
    with pytest.raises(ValidationError):
        Extraction.model_validate(data)


def _all_property_names(node: Any) -> set[str]:
    names: set[str] = set()
    if isinstance(node, dict):
        for key, value in node.get("properties", {}).items():
            names.add(key)
            names |= _all_property_names(value)
        for key, value in node.items():
            if key != "properties":
                names |= _all_property_names(value)
    elif isinstance(node, list):
        for item in node:
            names |= _all_property_names(item)
    return names


def test_schema_has_no_decision_fields() -> None:
    names = _all_property_names(output_schema())
    assert names, "schema should have properties"
    assert not names & FORBIDDEN_DECISION_FIELDS


def test_every_object_forbids_extra_keys_and_requires_all_fields() -> None:
    def walk(node: Any) -> None:
        if isinstance(node, dict):
            if node.get("type") == "object":
                assert node["additionalProperties"] is False
                assert set(node["required"]) == set(node["properties"])
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(output_schema())


def test_money_fields_are_strings_in_the_schema() -> None:
    schema = json.dumps(output_schema())
    # No amount is typed as a JSON number; only the confidence scores are numbers.
    props = output_schema()["properties"]
    for name in ("total_net", "total_vat", "total_gross"):
        types = {variant.get("type") for variant in props[name]["anyOf"]}
        assert types == {"string", "null"}
    assert '"type": "number"' in schema  # confidence only
