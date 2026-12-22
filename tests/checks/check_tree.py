import check_l10n_ids
import check_registration
from patched_tree import patched_tree


def find_problems() -> list[str]:
    with patched_tree() as patched:
        if patched.patch_problems:
            return patched.patch_problems
        return [
            *check_registration.find_problems(patched),
            *check_l10n_ids.find_problems(patched),
        ]
