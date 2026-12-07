from flask import Flask, request
import hashlib, os

app = Flask(__name__)

@app.route("/run")
def run():
    os.system("ping " + request.args.get("host"))
    return "ok"

def hash_pw(p):
    return hashlib.md5(p.encode()).hexdigest()

if __name__ == "__main__":
    app.run(debug=True)
