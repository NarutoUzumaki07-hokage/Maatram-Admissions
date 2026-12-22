"""Stage logs contain internal IDs and outcomes only. Keep applicant values out."""
import logging

log = logging.getLogger("kk360")
log.setLevel(logging.INFO)
log.propagate = False
handler = logging.StreamHandler()
handler.setFormatter(logging.Formatter("%(asctime)s pid=%(process)d %(message)s", "%Y-%m-%d %H:%M:%S"))
log.addHandler(handler)
