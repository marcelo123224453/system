# lokalny podglad strony: http://127.0.0.1:8790 (dluzsza kolejka polaczen, zeby nie gubic obrazkow)
import http.server as h, functools, pathlib
h.ThreadingHTTPServer.request_queue_size = 128
h.ThreadingHTTPServer(("127.0.0.1", 8790), functools.partial(h.SimpleHTTPRequestHandler, directory=str(pathlib.Path(__file__).parent / "site"))).serve_forever()
