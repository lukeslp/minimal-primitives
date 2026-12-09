"""Head mouse for a camera-free variant (variants.json "headMouse": true).

The camera-free build has no MediaPipe and no head or eye input. A variant that
also sets "headMouse" gets one camera input back that F-Droid can build from
source: adapters/headmouse.js, a template-matching head pointer with no model, no
WebAssembly and no third-party file. It moves the page's pointer, so the frame's
Look and hold (by Pointer) and the camera games' pointer play press what it rests on.

Build-only, like tools/camera_recipe.py: the game snapshots in imports/ are not
edited, every anchor must match exactly once, and the full build and any variant
without "headMouse" are untouched.

- Every page loads headmouse.js from the build's root, after the game's own scripts.
- The camera-free guard still hides the camera from the games (they stay on
  pointer); the page keeps one private way to it, for the head mouse alone.
"""

HIDE_CAMERA = "Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:undefined});"
# Taken before the camera is hidden, and handed only to headmouse.js by a getter it asks for by name.
KEEP_FOR_HEAD_MOUSE = ("(function(){var m=navigator.mediaDevices;"
                       "Object.defineProperty(window,'MINIMAL_HEADMOUSE_MEDIA',{value:function(){return m;}});})();")
SCRIPT = 'headmouse.js'


def wanted(game):
    return game.get('camera') is False and bool(game.get('headMouse'))


def once(text, old, new, path):
    if text.count(old) != 1:
        raise ValueError(f'Head mouse anchor drift in {path}: {old[:80]!r}, count={text.count(old)}')
    return text.replace(old, new, 1)


def transform(game, path, text, root):
    """Runs after tools/transforms.py, which placed the guard and hooks.js."""
    if not wanted(game) or not path.endswith('.html'):
        return text
    text = once(text, '<script>' + HIDE_CAMERA, '<script>' + KEEP_FOR_HEAD_MOUSE + HIDE_CAMERA, path)
    hooks = f'<script src="{root}/hooks.js"></script></body>'
    return once(text, hooks, f'<script src="{root}/hooks.js"></script><script src="{root}/{SCRIPT}"></script></body>', path)
