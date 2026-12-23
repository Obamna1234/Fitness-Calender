# Exercise demo renderer (design asset tool, not part of the app)
Renders 3D exercise GIFs with Blender (`pip install bpy`).
Body mesh: Antonia Polygon 1.2 (full-resolution AntoniaA-1.2.obj, ~39k vertices) by Olaf Delgado-Friedrichs, CC0, from github.com/odf/Antonia.Polygon-1.2-MeshOnly (not copied here; clone it and point `meas.py` at the OBJ).
Order: `meas.py` (scale, saves base.blend) -> `rig.py` -> `weights.py` -> `mkgif.py <squat|pushup|hinge|press|lunge|bridge>`.
Paths in the scripts are hard-coded to `/home/claude/hum`; change them first. Poses are hand-built and are a concept, not coaching-verified form.
