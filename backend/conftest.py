"""Settings that must be in place before any test imports numpy or polars."""
import os

# One thread per maths library, as the Dockerfile sets for production. Their
# pools are sized by the machine's cores, and on the small frames in these tests
# the extra threads only spend CPU. A value set in the shell still wins.
for _name in ("POLARS_MAX_THREADS", "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(_name, "1")
