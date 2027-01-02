"""Klik ganda di Windows untuk menjalankan Kanvas tanpa jendela CMD."""
import runpy
import sys
from pathlib import Path

server = Path(__file__).resolve().with_name("server.py")
sys.argv = [str(server), "--background", *sys.argv[1:]]
runpy.run_path(str(server), run_name="__main__")
