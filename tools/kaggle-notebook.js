export function buildKaggleNotebook(project, blenderScript) {
  if (!project || !Array.isArray(project.scenes) || project.scenes.length === 0) throw new Error('A ShortsForge project with at least one scene is required.');
  if (typeof blenderScript !== 'string' || !blenderScript.includes('PROJECT_DATA_PLACEHOLDER')) throw new Error('A valid ShortsForge Blender template is required.');
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(blenderScript)));
  const cells = [
    { cell_type: 'markdown', metadata: {}, source: [
      '# ShortsForge — Free Kaggle render\n', '\n',
      'This notebook renders the story exported from ShortsForge as a vertical H.264 MP4.\n', '\n',
      '**Before running:** enable Internet in notebook settings. GPU is optional and depends on Kaggle availability and your account quota. Sessions and usage are limited; this is a manual handoff, not an always-on render service.\n', '\n',
      'When rendering finishes, download the MP4 from the notebook output files.'
    ] },
    { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: [
      '# Install Blender and FFmpeg in this temporary Kaggle session.\n',
      '!apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y blender ffmpeg libegl1 libegl-mesa0 libgl1 libgl1-mesa-dri\n',
      '!blender --version | head -n 2\n',
      '!ffmpeg -version | head -n 1'
    ] },
    { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: [
      'import base64, pathlib\n',
      'script_b64 = "' + encoded + '"\n',
      'script_path = pathlib.Path("/kaggle/working/shortsforge_render.py")\n',
      'script_path.write_bytes(base64.b64decode(script_b64))\n',
      'print(f"Prepared {script_path}")'
    ] },
    { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: [
      'import os\n',
      'os.environ.setdefault("EGL_PLATFORM", "surfaceless")\n',
      '# Render the ShortsForge story. This may take several minutes.\n',
      '!blender -b --python /kaggle/working/shortsforge_render.py'
    ] },
    { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: [
      'from pathlib import Path\n',
      'video = Path("/kaggle/working/shortsforge-render.mp4")\n',
      'if not video.exists():\n',
      '    raise FileNotFoundError("Render did not create shortsforge-render.mp4. Check the Blender cell output.")\n',
      'print(f"Ready to download: {video} ({video.stat().st_size / 1024 / 1024:.1f} MB)")\n',
      'from IPython.display import FileLink, display\n',
      'display(FileLink(str(video)))'
    ] }
  ];
  return { cells, metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python', version: '3' } }, nbformat: 4, nbformat_minor: 5 };
}