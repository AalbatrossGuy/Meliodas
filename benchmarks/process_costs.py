import ctypes
import subprocess

LIBPROC = ctypes.CDLL("/usr/lib/libproc.dylib", use_errno=True)
RUSAGE_INFO_V4 = 4
MEBIBYTE = 1024 * 1024


class RusageInfoV4(ctypes.Structure):
    _fields_ = [
        ("uuid", ctypes.c_uint8 * 16),
        *(
            (name, ctypes.c_uint64)
            for name in (
                "user_time", "system_time", "package_idle_wakeups",
                "interrupt_wakeups", "pageins", "wired_size",
                "resident_size", "physical_footprint", "start_time",
                "exit_time", "child_user_time", "child_system_time",
                "child_package_idle_wakeups", "child_interrupt_wakeups",
                "child_pageins", "child_elapsed_time", "disk_bytes_read",
                "disk_bytes_written", "cpu_time_default",
                "cpu_time_maintenance", "cpu_time_background",
                "cpu_time_utility", "cpu_time_legacy",
                "cpu_time_user_initiated", "cpu_time_user_interactive",
                "billed_system_time", "serviced_system_time",
                "logical_writes", "lifetime_max_footprint", "instructions",
                "cycles", "billed_energy", "serviced_energy",
                "interval_max_footprint", "runnable_time",
            )
        ),
    ]


def usage_of(pid: int) -> RusageInfoV4:
    usage = RusageInfoV4()
    if LIBPROC.proc_pid_rusage(pid, RUSAGE_INFO_V4, ctypes.byref(usage)):
        raise ProcessLookupError(pid)
    return usage


def process_family(root_pid: int) -> list[int]:
    listing = subprocess.run(
        ["ps", "-A", "-o", "pid=,ppid="],
        capture_output=True, text=True, check=True,
    ).stdout
    parents = {
        int(pid): int(parent)
        for pid, parent in (line.split() for line in listing.splitlines())
    }
    family = [root_pid]
    for member in family:
        family.extend(pid for pid, up in parents.items() if up == member)
    return family


def family_usage(root_pid: int) -> dict[str, float]:
    usages = []
    for pid in process_family(root_pid):
        try:
            usages.append(usage_of(pid))
        except ProcessLookupError:
            continue
    return {
        "main process instructions (billion)": usages[0].instructions / 1e9,
        "all instructions (billion)": sum(u.instructions for u in usages) / 1e9,
        "memory (MiB)": sum(u.physical_footprint for u in usages) / MEBIBYTE,
        "idle wakeups": float(sum(u.package_idle_wakeups for u in usages)),
        "energy (mJ)": sum(u.billed_energy for u in usages) / 1e6,
        "processes": float(len(usages)),
    }
