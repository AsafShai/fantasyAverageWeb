"""The ``live`` block live-capable responses carry (plans/live_data_updates_design.md,
"Response contract addition")."""
from datetime import date, datetime
from typing import ClassVar, Optional

from pydantic import BaseModel, model_serializer


class LiveBlock(BaseModel):
    active: bool
    period: Optional[int] = None
    slate_date: Optional[date] = None
    as_of: Optional[datetime] = None
    games_total: int = 0
    games_live: int = 0
    games_final: int = 0
    official_updated_at: Optional[datetime] = None


class OmitWhenNone(BaseModel):
    """Leaves the fields named in ``omit_when_none`` out of the serialized
    response while they are None. Live-only fields use it, so with
    LIVE_STANDINGS_ENABLED off the JSON is exactly what it was before the
    fields existed."""
    omit_when_none: ClassVar[tuple[str, ...]] = ()

    # No return type: with one (even Any), Pydantic takes the JSON schema from it
    # and the OpenAPI schema of every model below becomes an empty {}.
    @model_serializer(mode='wrap')
    def _omit_absent(self, handler):
        data = handler(self)
        if isinstance(data, dict):
            for name in self.omit_when_none:
                if data.get(name) is None:
                    data.pop(name, None)
        return data


class LiveAware(OmitWhenNone):
    """Base of every response that can carry tonight's ``live`` block.

    ``live`` stays None while LIVE_STANDINGS_ENABLED is off, and is then left
    out of the serialized response altogether."""
    omit_when_none: ClassVar[tuple[str, ...]] = ('live',)
    live: Optional[LiveBlock] = None


def with_live(response: LiveAware, state) -> LiveAware:
    """A copy of ``response`` carrying ``state`` (a LiveState) as its ``live``
    block, or ``response`` itself when there is no state (flag off). A copy, so
    a memoised response is never changed."""
    if state is None:
        return response
    return response.model_copy(update={'live': LiveBlock(**state.to_dict())})
