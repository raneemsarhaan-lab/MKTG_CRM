'use client'

/**
 * Spec 034 (T033): the sidebar's tree (Spaces, their brand folders, brands), shared with the loading
 * frames so a frame can name the page it is opening without asking the server.
 */
import { createContext } from 'react'
import type { NavTree } from '@/types/index'

export const NavTreeContext = createContext<NavTree | null>(null)
